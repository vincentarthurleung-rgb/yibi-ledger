package com.yibi.ledger;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final String PAGE="file:///android_asset/index.html";
    private static final int EXPORT=100,IMPORT=101,MAX_BYTES=5*1024*1024;
    private WebView web;
    private LedgerDatabase ledger;
    private final ExecutorService files=Executors.newSingleThreadExecutor();
    private String pendingExport;
    private long lastBack;
    @SuppressLint({"SetJavaScriptEnabled","AddJavascriptInterface"})
    @Override public void onCreate(Bundle state){
        super.onCreate(state);ledger=new LedgerDatabase(this);web=new WebView(this);
        WebSettings settings=web.getSettings();settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(false);settings.setDatabaseEnabled(false);
        settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);settings.setAllowFileAccessFromFileURLs(false);settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setBlockNetworkLoads(true);settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);settings.setJavaScriptCanOpenWindowsAutomatically(false);
        WebView.setWebContentsDebuggingEnabled(false);
        web.addJavascriptInterface(new NativeBridge(),"YibiNative");
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){return !request.getUrl().toString().equals(PAGE)&&!request.getUrl().toString().startsWith(PAGE+"#");}
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
                String url=request.getUrl().toString();if(url.equals(PAGE)||url.startsWith(PAGE+"#")||url.startsWith("data:"))return null;
                return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onJsConfirm(WebView view,String url,String message,JsResult result){
                if(isFinishing()){result.cancel();return true;}
                new AlertDialog.Builder(MainActivity.this).setTitle("请确认").setMessage(message).setPositiveButton("继续",(d,w)->result.confirm()).setNegativeButton("取消",(d,w)->result.cancel()).setOnCancelListener(d->result.cancel()).show();return true;
            }
            @Override public boolean onJsAlert(WebView view,String url,String message,JsResult result){
                new AlertDialog.Builder(MainActivity.this).setMessage(message).setPositiveButton("确定",(d,w)->result.confirm()).setOnCancelListener(d->result.confirm()).show();return true;
            }
        });
        setContentView(web);web.loadUrl(PAGE);
    }
    private void message(String text){runOnUiThread(()->Toast.makeText(this,text,Toast.LENGTH_LONG).show());}
    public final class NativeBridge {
        @JavascriptInterface public String request(String path,String method,String body){
            try{
                if(body==null||body.length()>MAX_BYTES)throw new IllegalArgumentException("数据过大");
                JSONObject data=ledger.request(path,method,new JSONObject(body));return new JSONObject().put("ok",true).put("data",data).toString();
            }catch(Exception e){try{return new JSONObject().put("ok",false).put("error",e instanceof IllegalArgumentException||e instanceof org.json.JSONException?"数据格式或金额不正确，请检查后重试。":"本机保存失败，请检查手机可用空间；这次操作未确认保存。").toString();}catch(Exception ignored){return "{\"ok\":false,\"error\":\"本机保存失败\"}";}}
        }
        @JavascriptInterface public void exportFile(String name,String text,String mime){
            if(text==null||text.getBytes(StandardCharsets.UTF_8).length>MAX_BYTES){message("备份过大，请分月导出");return;}
            runOnUiThread(()->{
                if(pendingExport!=null){message("请先完成当前文件保存");return;}
                pendingExport=text;String safe=name==null?"Yibi_backup.json":name.replaceAll("[/\\\\]","_");
                Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime!=null&&mime.startsWith("text/csv")?"text/csv":"application/json").putExtra(Intent.EXTRA_TITLE,safe);
                try{startActivityForResult(intent,EXPORT);}catch(Exception e){pendingExport=null;message("无法打开系统文件保存器");}
            });
        }
        @JavascriptInterface public void pickBackup(){runOnUiThread(()->{
            Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
            try{startActivityForResult(intent,IMPORT);}catch(Exception e){message("无法打开系统文件选择器");}
        });}
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==EXPORT){
            String text=pendingExport;pendingExport=null;
            if(result!=RESULT_OK||data==null||data.getData()==null||text==null)return;
            Uri uri=data.getData();files.execute(()->{try(OutputStream out=getContentResolver().openOutputStream(uri,"wt")){if(out==null)throw new IllegalStateException();out.write(text.getBytes(StandardCharsets.UTF_8));out.flush();message("文件已保存到所选文件夹");}catch(Exception e){message("文件保存失败，请重新导出");}});
        }
        if(request==IMPORT&&result==RESULT_OK&&data!=null&&data.getData()!=null){
            Uri uri=data.getData();files.execute(()->{
                try(InputStream in=getContentResolver().openInputStream(uri);ByteArrayOutputStream out=new ByteArrayOutputStream()){
                    if(in==null)throw new IllegalStateException();byte[] buffer=new byte[8192];int size;
                    while((size=in.read(buffer))!=-1){if(out.size()+size>MAX_BYTES)throw new IllegalArgumentException();out.write(buffer,0,size);}
                    String content=new String(out.toByteArray(),StandardCharsets.UTF_8);
                    runOnUiThread(()->{if(!isFinishing())web.evaluateJavascript("window.yibiReceiveBackup("+JSONObject.quote(content)+");",null);});
                }catch(Exception e){message("无法读取备份，请选择不超过 5MB 的一笔 JSON 备份");}
            });
        }
    }
    @Override public void onBackPressed(){
        web.evaluateJavascript("(()=>{const d=document.querySelector('dialog[open]');if(d){d.close();return 'closed';}if(document.body.dataset.view!=='quick'){document.querySelector('[data-tab=quick]').click();return 'closed';}return 'exit';})()",value->{
            if(!"\"exit\"".equals(value))return;long now=System.currentTimeMillis();if(now-lastBack<2000)finish();else{lastBack=now;message("再按一次退出；未保存的金额不会记入账本");}
        });
    }
    @Override protected void onDestroy(){web.removeJavascriptInterface("YibiNative");web.destroy();files.shutdown();ledger.close();super.onDestroy();}
}
