package com.yibi.ledger;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.time.LocalDate;
import java.time.Instant;
import java.util.Arrays;

public final class LedgerDatabase extends SQLiteOpenHelper {
    public LedgerDatabase(Context context) { super(context, "ledger.db", null, 1); }
    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE entries(id TEXT PRIMARY KEY,type TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount>0 AND amount<=999999999),category TEXT NOT NULL,date TEXT NOT NULL,note TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL)");
        db.execSQL("CREATE INDEX entries_date ON entries(date)");
        db.execSQL("CREATE TABLE settings(key TEXT PRIMARY KEY,value INTEGER NOT NULL)");
    }
    @Override public void onUpgrade(SQLiteDatabase db,int oldVersion,int newVersion) { throw new IllegalStateException("未知的数据库版本，请保留备份后更新"); }
    private JSONObject validate(JSONObject b) throws JSONException {
        String id=b.getString("id"),type=b.getString("type"),category=b.getString("category"),date=b.getString("date"),note=b.getString("note");
        if(!id.matches("[a-fA-F0-9-]{36}"))throw new IllegalArgumentException("记录编号不正确");
        String[] allowed;
        if(type.equals("expense")) allowed=new String[]{"餐饮","购物","交通","学习","娱乐","居住","医疗","其他"};
        else if(type.equals("income")) allowed=new String[]{"生活费","工资","兼职","奖学金","红包","其他"};
        else throw new IllegalArgumentException("收支类型不正确");
        if(!Arrays.asList(allowed).contains(category))throw new IllegalArgumentException("分类不正确");
        long amount=exactMoney(b,"amount",false);
        if(!date.matches("\\d{4}-\\d{2}-\\d{2}")||!LocalDate.parse(date).toString().equals(date))throw new IllegalArgumentException("日期不正确");
        if(note.length()>200)throw new IllegalArgumentException("备注最多 200 字");
        String now=Instant.now().toString();
        return new JSONObject().put("id",id).put("type",type).put("amount",amount).put("category",category).put("date",date).put("note",note).put("created_at",b.optString("created_at",now)).put("updated_at",now);
    }
    private long exactMoney(JSONObject b,String field,boolean allowZero) throws JSONException {
        Object raw=b.get(field);
        if(!(raw instanceof Number))throw new IllegalArgumentException("金额不正确");
        double value=((Number)raw).doubleValue();long amount=((Number)raw).longValue();
        if(!Double.isFinite(value)||value!=amount||amount<(allowZero?0:1)||amount>999999999L)throw new IllegalArgumentException("金额不正确");
        return amount;
    }
    private void upsert(SQLiteDatabase db,JSONObject record,boolean keepCreated) throws JSONException {
        if(keepCreated){try(Cursor c=db.rawQuery("SELECT created_at FROM entries WHERE id=?",new String[]{record.getString("id")})){if(c.moveToFirst())record.put("created_at",c.getString(0));}}
        ContentValues values=new ContentValues();
        for(String key:new String[]{"id","type","category","date","note","created_at","updated_at"})values.put(key,record.getString(key));
        values.put("amount",record.getLong("amount"));
        if(db.insertWithOnConflict("entries",null,values,SQLiteDatabase.CONFLICT_REPLACE)<0)throw new android.database.sqlite.SQLiteException("无法写入账单");
    }
    public synchronized JSONObject request(String path,String method,JSONObject body) throws JSONException {
        SQLiteDatabase db=getWritableDatabase();
        if(path.equals("data")&&method.equals("GET")){
            JSONArray rows=new JSONArray();
            try(Cursor c=db.rawQuery("SELECT * FROM entries ORDER BY date DESC,created_at DESC",null)){
                while(c.moveToNext()){
                    JSONObject row=new JSONObject();for(String column:c.getColumnNames()){int i=c.getColumnIndexOrThrow(column);if(column.equals("amount"))row.put(column,c.getLong(i));else row.put(column,c.getString(i));}rows.put(row);
                }
            }
            long budget=0;try(Cursor c=db.rawQuery("SELECT value FROM settings WHERE key='budget'",null)){if(c.moveToFirst())budget=c.getLong(0);}
            return new JSONObject().put("entries",rows).put("budget",budget).put("storageKind","应用本地 SQLite 数据库");
        }
        if(path.equals("entries")&&method.equals("PUT")){JSONObject record=validate(body);db.beginTransaction();try{upsert(db,record,true);db.setTransactionSuccessful();}finally{db.endTransaction();}return new JSONObject().put("ok",true);}
        if(path.startsWith("entries/")&&method.equals("DELETE")){db.delete("entries","id=?",new String[]{path.substring("entries/".length())});return new JSONObject().put("ok",true);}
        if(path.equals("budget")&&method.equals("PUT")){long amount=exactMoney(body,"amount",true);ContentValues v=new ContentValues();v.put("key","budget");v.put("value",amount);if(db.insertWithOnConflict("settings",null,v,SQLiteDatabase.CONFLICT_REPLACE)<0)throw new android.database.sqlite.SQLiteException("无法写入设置");return new JSONObject().put("ok",true);}
        if(path.equals("restore")&&method.equals("POST")){
            JSONArray input=body.getJSONArray("entries");if(input.length()>10000)throw new IllegalArgumentException("备份最多 10000 条");
            JSONArray valid=new JSONArray();for(int i=0;i<input.length();i++)valid.put(validate(input.getJSONObject(i)));
            db.beginTransaction();try{for(int i=0;i<valid.length();i++)upsert(db,valid.getJSONObject(i),false);db.setTransactionSuccessful();}finally{db.endTransaction();}
            return new JSONObject().put("ok",true);
        }
        throw new IllegalArgumentException("不支持的本地操作");
    }
}
