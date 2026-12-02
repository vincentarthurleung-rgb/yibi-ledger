package com.yibi.ledger;
import android.content.Context;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;
@RunWith(RobolectricTestRunner.class)
@Config(sdk=28,manifest=Config.NONE)
public class LedgerDatabaseTest {
    private Context context;private LedgerDatabase db;
    private JSONObject row(long amount)throws Exception{return new JSONObject().put("id","aaaabbbb-cccc-4ddd-8eee-ffffffffffff").put("type","income").put("amount",amount).put("category","生活费").put("date","2026-12-03").put("note","SQLite 本地测试");}
    private JSONObject read()throws Exception{return db.request("data","GET",new JSONObject());}
    @Before public void before(){context=RuntimeEnvironment.getApplication();context.deleteDatabase("ledger.db");db=new LedgerDatabase(context);}
    @After public void after(){db.close();context.deleteDatabase("ledger.db");}
    @Test public void persistsAndEditsWithoutDuplicates()throws Exception{
        assertEquals(0,read().getJSONArray("entries").length());db.request("entries","PUT",row(1000));db.close();db=new LedgerDatabase(context);
        assertEquals(1000,read().getJSONArray("entries").getJSONObject(0).getLong("amount"));db.request("entries","PUT",row(2000));assertEquals(1,read().getJSONArray("entries").length());assertEquals(2000,read().getJSONArray("entries").getJSONObject(0).getLong("amount"));
        db.request("entries/aaaabbbb-cccc-4ddd-8eee-ffffffffffff","DELETE",new JSONObject());assertEquals(0,read().getJSONArray("entries").length());
    }
    @Test public void invalidImportDoesNotPartiallyOverwrite()throws Exception{
        db.request("entries","PUT",row(1000));JSONArray bad=new JSONArray().put(row(2000)).put(row(-1));boolean rejected=false;
        try{db.request("restore","POST",new JSONObject().put("entries",bad));}catch(Exception e){rejected=true;}assertTrue(rejected);assertEquals(1000,read().getJSONArray("entries").getJSONObject(0).getLong("amount"));
        db.request("restore","POST",new JSONObject().put("entries",new JSONArray().put(row(3000))));assertEquals(3000,read().getJSONArray("entries").getJSONObject(0).getLong("amount"));
    }
    @Test public void budgetAndValidation()throws Exception{
        db.request("budget","PUT",new JSONObject().put("amount",12345));assertEquals(12345,read().getLong("budget"));
        for(JSONObject bad:new JSONObject[]{row(1).put("amount",1.5),row(0),row(1).put("date","2026-02-30"),row(1).put("category","不存在")}){boolean rejected=false;try{db.request("entries","PUT",bad);}catch(Exception e){rejected=true;}assertTrue(rejected);}assertEquals(0,read().getJSONArray("entries").length());
    }
}
