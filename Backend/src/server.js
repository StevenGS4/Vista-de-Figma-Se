import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { pool } from './config/database.js';
import { parseCookies,rejectCrossOriginWrites } from './http.js';
import { closeLiveStreams, observeLiveWrites, openLiveStream } from './live-events.js';
import { authRouter, requireAuth } from './auth.js';
import { usersRouter } from './users.js';
import { tramiteRouter } from './tramite.js';
import { transfersRouter } from './transfers.js';
import { physicalLayoutRouter } from './physical-layout.js';
import { concentrationRouter } from './concentration.js';
import { disposalsRouter } from './disposals.js';
import { loansRouter } from './loans.js';
import { catalogsRouter } from './catalogs.js';
import { adminCatalogRouter } from './admin-catalog.js';
import { exportsRouter } from './exports.js';
import { homeRouter } from './home.js';
import { areaControlRouter } from './area-control.js';
import { startTrashRetention } from './trash-retention.js';

import {systemRouter} from './system.js';
import {maintenanceRouter} from './maintenance.js';
import {maintenanceScheduleRouter,startMaintenanceScheduler} from './maintenance-scheduler.js';
import {backupRouter,startBackupScheduler} from './maintenance-backups.js';
const app=express();
const port=Number(process.env.PORT||3001);
const isProduction = process.env.NODE_ENV === 'production';
const host = isProduction ? '0.0.0.0' : '127.0.0.1';
if (isProduction && !process.env.FRONTEND_ORIGIN && process.env.RENDER_EXTERNAL_URL) {
  process.env.FRONTEND_ORIGIN = new URL(process.env.RENDER_EXTERNAL_URL).origin;
}
const origin=process.env.FRONTEND_ORIGIN||'http://localhost:8443';

app.disable('x-powered-by');
app.use(cors({origin,credentials:true}));
app.use(parseCookies);
app.post('/api/transferencias/:id/evidencia-firmada',rejectCrossOriginWrites,requireAuth,express.json({limit:'140mb'}));
app.use(express.json({limit:'50mb'}));
app.use('/api',rejectCrossOriginWrites,observeLiveWrites);
app.get('/api/live',requireAuth,openLiveStream);
app.get('/api/health',(_req,res)=>res.json({ok:true,service:'semarnat-backend',database:'no verificada en esta ruta'}));
app.get('/api/db/status',async(_req,res)=>{
 try{const [rows]=await pool.query('SELECT 1 AS conexion');res.json({ok:rows[0].conexion===1,database:'conectada'});}
 catch(error){console.error('Error de MySQL:',error.code||error.message);res.status(503).json({ok:false,database:'sin conexión'});}
});
app.use('/api/system',systemRouter);
app.use('/api/mantenimiento/programacion',maintenanceScheduleRouter);
app.use('/api/mantenimiento/respaldos',backupRouter);
app.use('/api/mantenimiento',maintenanceRouter);
app.use('/api/auth',authRouter);
app.use('/api/users',usersRouter);
app.use('/api/tramite',tramiteRouter);
app.use('/api/transferencias',transfersRouter);
app.use('/api/ubicaciones-fisicas',physicalLayoutRouter);
app.use('/api/concentracion',concentrationRouter);
app.use('/api/bajas',disposalsRouter);
app.use('/api/prestamos',loansRouter);
app.use('/api/catalogos',catalogsRouter);
app.use('/api/admin-catalog',adminCatalogRouter);
app.use('/api/inventarios',exportsRouter);
app.use('/api/inicio',homeRouter);
app.use('/api/control-area',areaControlRouter);
if (isProduction) {
  app.use(express.static(fileURLToPath(new URL('../../dist/', import.meta.url))));
}
app.use((err,_req,res,_next)=>{
 console.error('Error de API:',err.code||err.message);
 res.status(err.status||500).json({error:err.status?err.message:'Error interno del servidor'});
});
const server=app.listen(port,host,()=>console.log(`Backend SEMARNAT escuchando en http://${host}:${port}`));
const stopRetention=startTrashRetention();
const stopMaintenance=startMaintenanceScheduler();
const stopBackups=startBackupScheduler();
const close=()=>{stopRetention();closeLiveStreams();server.close(async()=>{await Promise.all([stopMaintenance(),stopBackups()]);await pool.end();process.exit(0);});};
process.on('SIGINT',close);
process.on('SIGTERM',close);
