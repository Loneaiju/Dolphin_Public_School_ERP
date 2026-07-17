require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Database = require('better-sqlite3');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'change-this-secret-before-production';
const dbPath = process.env.DB_PATH || path.join(__dirname, 'data', 'ledger-erp.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

const ROLES = ['super_admin','admin','teacher','accountant','librarian','student','parent'];
const STATE_KEYS = ['students','attendance','fees','exams','achievements','staffTT','library','transport','notifications','settings'];
const WRITE_PERMISSIONS = {
  students:['super_admin','admin'], attendance:['super_admin','admin','teacher'],
  fees:['super_admin','admin','accountant'], exams:['super_admin','admin','teacher'], achievements:['super_admin','admin','teacher'],
  staffTT:['super_admin','admin'], library:['super_admin','admin','librarian'],
  transport:['super_admin','admin'], notifications:['super_admin','admin','teacher'], settings:['super_admin','admin']
};

db.exec(`
CREATE TABLE IF NOT EXISTS schools (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  subscription_status TEXT NOT NULL DEFAULT 'trial',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  school_id INTEGER,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',
  linked_student_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(school_id) REFERENCES schools(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS tenant_state (
  school_id INTEGER NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (school_id,key),
  FOREIGN KEY(school_id) REFERENCES schools(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  school_id INTEGER,
  user_id INTEGER,
  action TEXT NOT NULL,
  details TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);

// Safe migration for older project databases.
const userCols = db.prepare('PRAGMA table_info(users)').all().map(c=>c.name);
if(!userCols.includes('school_id')) db.exec('ALTER TABLE users ADD COLUMN school_id INTEGER');
if(!userCols.includes('linked_student_id')) db.exec('ALTER TABLE users ADD COLUMN linked_student_id TEXT');
if(!userCols.includes('phone')) db.exec('ALTER TABLE users ADD COLUMN phone TEXT');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone_unique ON users(phone) WHERE phone IS NOT NULL');
const legacyUsers = db.prepare('SELECT COUNT(*) AS n FROM users WHERE school_id IS NULL').get().n;
if(legacyUsers){
  let school = db.prepare("SELECT * FROM schools WHERE slug='legacy-school'").get();
  if(!school){
    const info = db.prepare("INSERT INTO schools(name,slug,subscription_status) VALUES('Ledger School','legacy-school','active')").run();
    school = {id:info.lastInsertRowid};
  }
  db.prepare('UPDATE users SET school_id=? WHERE school_id IS NULL').run(school.id);
}

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '3mb' }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, max: 100 }));

function slugify(value){
  return String(value||'school').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60) || 'school';
}
function uniqueSlug(name){
  const base=slugify(name); let slug=base, i=2;
  while(db.prepare('SELECT 1 FROM schools WHERE slug=?').get(slug)) slug=`${base}-${i++}`;
  return slug;
}
function profileFor(user){
  const school=db.prepare('SELECT id,name,slug,subscription_status FROM schools WHERE id=?').get(user.school_id);
  return {id:user.id,name:user.name,email:user.email,phone:user.phone||'',role:user.role,schoolId:user.school_id,school,linkedStudentId:user.linked_student_id||null};
}
function signUser(user){
  return jwt.sign({ id:user.id, email:user.email, role:user.role, schoolId:user.school_id }, JWT_SECRET, { expiresIn:'12h' });
}
function auth(req,res,next){
  const header=req.headers.authorization || '';
  const token=header.startsWith('Bearer ') ? header.slice(7) : '';
  if(!token) return res.status(401).json({error:'Authentication token required.'});
  try{ req.user=jwt.verify(token,JWT_SECRET); next(); }
  catch(e){ return res.status(401).json({error:'Invalid or expired authentication token.'}); }
}
function allow(...roles){ return (req,res,next)=>roles.includes(req.user.role)?next():res.status(403).json({error:'You do not have permission to perform this action.'}); }
function audit(req,action,details=''){
  try{ db.prepare('INSERT INTO audit_logs(school_id,user_id,action,details) VALUES(?,?,?,?)').run(req.user.schoolId,req.user.id,action,String(details).slice(0,1000)); }catch{}
}

app.post('/api/auth/signup', async (req,res)=>{
  const name=String(req.body.name||'').trim();
  const schoolName=String(req.body.schoolName||'').trim();
  const email=String(req.body.email||'').trim().toLowerCase();
  const password=String(req.body.password||'');
  if(!name || !schoolName || !/^\S+@\S+\.\S+$/.test(email) || password.length<6)
    return res.status(400).json({error:'School name, valid administrator details, and a 6-character password are required.'});
  try{
    const hash=await bcrypt.hash(password,12);
    const result=db.transaction(()=>{
      const s=db.prepare('INSERT INTO schools(name,slug) VALUES(?,?)').run(schoolName,uniqueSlug(schoolName));
      const u=db.prepare("INSERT INTO users(school_id,name,email,password_hash,role) VALUES(?,?,?,?, 'admin')").run(s.lastInsertRowid,name,email,hash);
      return {schoolId:s.lastInsertRowid,userId:u.lastInsertRowid};
    })();
    res.status(201).json({id:result.userId,message:'School administrator account created.'});
  }catch(e){
    if(String(e.message).includes('UNIQUE')) return res.status(409).json({error:'An account with this email already exists.'});
    console.error(e); res.status(500).json({error:'Could not create account.'});
  }
});

app.post('/api/auth/login', async (req,res)=>{
  const identifier=String(req.body.identifier||req.body.email||'').trim().toLowerCase();
  const password=String(req.body.password||'');
  const digits=identifier.replace(/\D/g,'');
  const user=identifier.includes('@')
    ? db.prepare('SELECT * FROM users WHERE email=?').get(identifier)
    : db.prepare('SELECT * FROM users WHERE phone=?').get(digits);
  if(!user || !(await bcrypt.compare(password,user.password_hash))) return res.status(401).json({error:'Incorrect email/phone number or password.'});
  res.json({token:signUser(user),user:profileFor(user)});
});

app.get('/api/auth/me',auth,(req,res)=>{
  const user=db.prepare('SELECT * FROM users WHERE id=? AND school_id=?').get(req.user.id,req.user.schoolId);
  if(!user) return res.status(404).json({error:'Account not found.'});
  res.json(profileFor(user));
});

// Demo recovery endpoint. Replace with emailed, expiring reset tokens before production.
app.post('/api/auth/reset-password', async (req,res)=>{
  const email=String(req.body.email||'').trim().toLowerCase();
  const password=String(req.body.password||'');
  if(password.length<6) return res.status(400).json({error:'Password must contain at least 6 characters.'});
  const user=db.prepare('SELECT id FROM users WHERE email=?').get(email);
  if(!user) return res.status(404).json({error:'No account was found for this email.'});
  db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(await bcrypt.hash(password,12),user.id);
  res.json({message:'Password updated.'});
});

app.get('/api/state', auth, (req,res)=>{
  const rows=db.prepare('SELECT key,value FROM tenant_state WHERE school_id=?').all(req.user.schoolId);
  const result={};
  for(const row of rows){ try{ result[row.key]=JSON.parse(row.value); }catch{ result[row.key]=null; } }
  if(['student','parent'].includes(req.user.role)){
    const account=db.prepare('SELECT linked_student_id FROM users WHERE id=?').get(req.user.id);
    const sid=account?.linked_student_id;
    if(sid){
      result.students=(result.students||[]).filter(s=>s.id===sid);
      result.fees=(result.fees||[]).filter(f=>f.studentId===sid);
      result.achievements=(result.achievements||[]).filter(a=>a.studentId===sid);
      if(result.exams?.grades) result.exams={...result.exams,grades:result.exams.grades.filter(g=>g.studentId===sid)};
      const attendance={};
      for(const [date,classes] of Object.entries(result.attendance||{})){
        for(const [cls,records] of Object.entries(classes||{})) if(records && sid in records){
          attendance[date]??={}; attendance[date][cls]={[sid]:records[sid]};
        }
      }
      result.attendance=attendance;
    }else{
      result.students=[]; result.fees=[]; result.achievements=[]; result.attendance={};
      if(result.exams?.grades) result.exams={...result.exams,grades:[]};
    }
  }
  res.json(result);
});

app.put('/api/state/:key', auth, (req,res)=>{
  const key=req.params.key;
  if(!STATE_KEYS.includes(key)) return res.status(400).json({error:'Invalid data section.'});
  if(!(WRITE_PERMISSIONS[key]||[]).includes(req.user.role)) return res.status(403).json({error:'Your role cannot update this section.'});
  const value=JSON.stringify(req.body.value ?? null);
  db.prepare(`INSERT INTO tenant_state (school_id,key,value,updated_at) VALUES (?,?,?,CURRENT_TIMESTAMP)
              ON CONFLICT(school_id,key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP`).run(req.user.schoolId,key,value);
  audit(req,'state.update',key);
  res.json({saved:true,key});
});

app.get('/api/users',auth,allow('super_admin','admin'),(req,res)=>{
  const rows=db.prepare('SELECT id,name,email,phone,role,linked_student_id,created_at FROM users WHERE school_id=? ORDER BY created_at DESC').all(req.user.schoolId);
  res.json(rows);
});
app.post('/api/users',auth,allow('super_admin','admin'),async(req,res)=>{
  const name=String(req.body.name||'').trim();
  let email=String(req.body.email||'').trim().toLowerCase();
  const phone=String(req.body.phone||'').replace(/\D/g,'');
  const password=String(req.body.password||'');
  const role=String(req.body.role||'teacher');
  const linked=String(req.body.linkedStudentId||'').trim()||null;
  if(role==='parent' && !email && phone) email=`${phone}@parent.dolphin.local`;
  if(!name || !/^\S+@\S+\.\S+$/.test(email) || password.length<6 || !ROLES.includes(role) || role==='super_admin')
    return res.status(400).json({error:'Valid name, email (or parent phone), role, and 6-character password are required.'});
  if(role==='parent' && phone.length<10) return res.status(400).json({error:'Parent phone number must contain at least 10 digits.'});
  try{
    const info=db.prepare('INSERT INTO users(school_id,name,email,phone,password_hash,role,linked_student_id) VALUES(?,?,?,?,?,?,?)')
      .run(req.user.schoolId,name,email,phone||null,await bcrypt.hash(password,12),role,linked);
    audit(req,'user.create',`${role}:${email}:${phone}`);
    res.status(201).json({id:info.lastInsertRowid});
  }catch(e){
    if(String(e.message).includes('UNIQUE')) return res.status(409).json({error:'This email or phone number is already registered.'});
    res.status(500).json({error:'Could not create user.'});
  }
});
app.delete('/api/users/:id',auth,allow('super_admin','admin'),(req,res)=>{
  const id=Number(req.params.id);
  if(id===req.user.id) return res.status(400).json({error:'You cannot delete your own account.'});
  const info=db.prepare("DELETE FROM users WHERE id=? AND school_id=? AND role!='super_admin'").run(id,req.user.schoolId);
  if(!info.changes) return res.status(404).json({error:'User not found.'});
  audit(req,'user.delete',String(id));
  res.json({deleted:true});
});

app.get('/api/audit',auth,allow('super_admin','admin'),(req,res)=>{
  res.json(db.prepare('SELECT action,details,created_at FROM audit_logs WHERE school_id=? ORDER BY id DESC LIMIT 100').all(req.user.schoolId));
});

app.get('/api/health',(req,res)=>res.json({status:'ok',product:'Dolphin Public School Magam ERP'}));
app.use(express.static(path.join(__dirname,'public')));
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
app.listen(PORT,()=>console.log(`Dolphin School ERP running on http://localhost:${PORT}`));
