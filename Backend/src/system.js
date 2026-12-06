import {Router} from 'express';
import {pool} from './config/database.js';
import {requireAuth,requireAdmin} from './auth.js';
export const systemRouter=Router();
systemRouter.get('/schema',requireAuth,requireAdmin,async(_req,res,next)=>{
 try{
 const queries=[
 "SELECT TABLE_NAME AS name,TABLE_TYPE AS kind FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME",
 "SELECT TABLE_NAME AS tableName,COLUMN_NAME AS name,COLUMN_TYPE AS type,IS_NULLABLE AS nullable,COLUMN_KEY AS columnKey FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME,ORDINAL_POSITION",
 "SELECT TABLE_NAME AS child,COLUMN_NAME AS columnName,REFERENCED_TABLE_NAME AS parent,REFERENCED_COLUMN_NAME AS parentColumn FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME,CONSTRAINT_NAME,ORDINAL_POSITION",
 "SELECT TRIGGER_NAME AS name,EVENT_OBJECT_TABLE AS tableName,ACTION_TIMING AS timing,EVENT_MANIPULATION AS event FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE()",
 "SELECT ROUTINE_NAME AS name,ROUTINE_TYPE AS kind FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=DATABASE()",
 "SELECT TABLE_NAME AS tableName,INDEX_NAME AS name,COLUMN_NAME AS columnName,NON_UNIQUE AS nonUnique FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE()",
 "SELECT EVENT_NAME AS name,STATUS AS status FROM information_schema.EVENTS WHERE EVENT_SCHEMA=DATABASE()",
 "SELECT TABLE_NAME AS tableName,CONSTRAINT_NAME AS name,CONSTRAINT_TYPE AS kind FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE()"];
 const [tables,columns,relations,triggers,routines,indexes,events,constraints]=(await Promise.all(queries.map(sql=>pool.query(sql)))).map(([rows])=>rows);
 res.set('Cache-Control','private, no-store').json({tables,columns,relations,triggers,routines,indexes,events,constraints,updatedAt:new Date().toISOString()});
 }catch(e){next(e);}
});
