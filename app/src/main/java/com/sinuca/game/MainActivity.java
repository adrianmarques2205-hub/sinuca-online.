package com.sinuca.game;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebChromeClient;
import android.webkit.ConsoleMessage;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.view.View;

import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.firestore.FieldValue;
import com.google.firebase.firestore.FirebaseFirestore;

import org.json.JSONObject;
import java.util.HashMap;
import java.util.Map;

public class MainActivity extends Activity {
  private WebView webView;
  private FirebaseAuth auth;
  private FirebaseFirestore db;

  @Override public void onCreate(Bundle b) {
    super.onCreate(b);
    auth = FirebaseAuth.getInstance();
    db = FirebaseFirestore.getInstance();
    getWindow().getDecorView().setSystemUiVisibility(
      View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION |
      View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE |
      View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    webView = new WebView(this);
    webView.setBackgroundColor(0xff101820);
    WebSettings s = webView.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setAllowFileAccess(true);
    s.setAllowContentAccess(false);
    s.setAllowFileAccessFromFileURLs(false);
    s.setAllowUniversalAccessFromFileURLs(false);
    s.setJavaScriptCanOpenWindowsAutomatically(false);
    s.setSupportMultipleWindows(false);
    s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    webView.addJavascriptInterface(new FirebaseBridge(), "SinucaFirebase");
    webView.setWebViewClient(new WebViewClient() {
      private boolean isLocalGameUrl(String url) {
        return url != null && (url.equals("file:///android_asset/index.html") || url.startsWith("file:///android_asset/"));
      }
      @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        return !isLocalGameUrl(request.getUrl().toString());
      }
      @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
        return !isLocalGameUrl(url);
      }
      @Override public void onPageFinished(WebView view, String url) {
        super.onPageFinished(view, url);
        view.evaluateJavascript("(function(){document.getElementById('loginGuest').click();window.selectLobbyTable('Brasil');window.showPanel('home');var cards=document.querySelectorAll('#lobbyTableRail .lobbyTableCard').length,more=document.querySelectorAll('#panelContent .tile').length;window.closePanel();window.newGame();return (!!window.__sinucaBootComplete)+':'+cards+':'+more+':'+(document.getElementById('mainMenu').style.display==='none')+':'+(document.getElementById('app').style.display==='flex')})()", value -> Log.i("SinucaBoot", "diagnostics=" + value));
        FirebaseUser user = auth.getCurrentUser();
        if (user != null) {
          sendResult(true, "Sessão restaurada.", user);
        }
      }
    });
    webView.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onConsoleMessage(ConsoleMessage message) {
        if (message.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
          Log.e("SinucaWeb", message.message() + " @" + message.sourceId() + ":" + message.lineNumber());
        }
        return true;
      }
    });
    setContentView(webView);
    webView.loadUrl("file:///android_asset/index.html");
  }

  private void sendResult(boolean ok, String message, FirebaseUser user) {
    try {
      JSONObject result = new JSONObject();
      result.put("ok", ok);
      result.put("message", message == null ? "" : message);
      if (user != null) {
        result.put("uid", user.getUid());
        result.put("email", user.getEmail() == null ? "" : user.getEmail());
        result.put("name", user.getDisplayName() == null ? "" : user.getDisplayName());
      }
      final String script = "window.onFirebaseAuthResult && window.onFirebaseAuthResult(" + result.toString() + ");";
      runOnUiThread(() -> {
        if (webView != null) webView.evaluateJavascript(script, null);
      });
    } catch (Exception ignored) { }
  }

  private void sendTokenResult(boolean ok, String token, String message) {
    try {
      JSONObject result = new JSONObject();
      result.put("ok", ok);
      result.put("token", token == null ? "" : token);
      result.put("message", message == null ? "" : message);
      final String script = "window.onFirebaseTokenResult && window.onFirebaseTokenResult(" + result.toString() + ");";
      runOnUiThread(() -> { if (webView != null) webView.evaluateJavascript(script, null); });
    } catch (Exception ignored) { }
  }

  private void saveUserProfile(FirebaseUser user, String displayName, boolean isNew) {
    if (user == null) { sendResult(false, "Não foi possível identificar a conta.", null); return; }
    Map<String, Object> profile = new HashMap<>();
    profile.put("uid", user.getUid());
    profile.put("email", user.getEmail() == null ? "" : user.getEmail());
    if (displayName != null && !displayName.trim().isEmpty()) {
      profile.put("displayName", displayName.trim());
    } else if (user.getDisplayName() != null) {
      profile.put("displayName", user.getDisplayName());
    }
    profile.put("updatedAt", FieldValue.serverTimestamp());
    if (isNew) profile.put("createdAt", FieldValue.serverTimestamp());
    db.collection("users").document(user.getUid()).set(profile, com.google.firebase.firestore.SetOptions.merge())
      .addOnSuccessListener(unused -> sendResult(true, isNew ? "Conta criada e perfil salvo!" : "Login realizado com sucesso!", user))
      .addOnFailureListener(e -> sendResult(true, "Login realizado. Não foi possível salvar o perfil no Firestore: " + friendlyError(e), user));
  }

  private String friendlyError(Exception e) {
    String m = e.getMessage();
    if (m == null) return "Tente novamente.";
    if (m.contains("PERMISSION_DENIED")) return "Acesso ao Firestore bloqueado. Confira as regras do banco.";
    if (m.contains("NETWORK")) return "Sem conexão com a internet. Tente novamente.";
    return m;
  }

  private class FirebaseBridge {
    @JavascriptInterface public void restoreSession() {
      FirebaseUser user = auth.getCurrentUser();
      if (user != null) sendResult(true, "Sessão restaurada automaticamente.", user);
      else sendResult(false, "", null);
    }

    @JavascriptInterface public void register(String email, String password, String displayName) {
      String e = email == null ? "" : email.trim();
      String p = password == null ? "" : password;
      String n = displayName == null ? "" : displayName.trim();
      if (e.isEmpty() || p.length() < 6) { sendResult(false, "Informe um e-mail válido e uma senha com pelo menos 6 caracteres.", null); return; }
      if (n.isEmpty()) { sendResult(false, "Digite seu nome de jogador.", null); return; }
      auth.createUserWithEmailAndPassword(e, p)
        .addOnSuccessListener(result -> saveUserProfile(result.getUser(), n, true))
        .addOnFailureListener(error -> sendResult(false, friendlyError(error), null));
    }

    @JavascriptInterface public void login(String email, String password) {
      String e = email == null ? "" : email.trim();
      String p = password == null ? "" : password;
      if (e.isEmpty() || p.isEmpty()) { sendResult(false, "Digite seu e-mail e sua senha.", null); return; }
      auth.signInWithEmailAndPassword(e, p)
        .addOnSuccessListener(result -> saveUserProfile(result.getUser(), null, false))
        .addOnFailureListener(error -> sendResult(false, friendlyError(error), null));
    }

    @JavascriptInterface public void resetPassword(String email) {
      String e = email == null ? "" : email.trim();
      if (e.isEmpty()) { sendResult(false, "Digite seu e-mail para receber o link de recuperação.", null); return; }
      auth.sendPasswordResetEmail(e)
        .addOnSuccessListener(unused -> sendResult(true, "Enviamos um link de recuperação para seu e-mail.", null))
        .addOnFailureListener(error -> sendResult(false, friendlyError(error), null));
    }

    @JavascriptInterface public void getIdToken() {
      FirebaseUser user = auth.getCurrentUser();
      if (user == null) { sendTokenResult(false, "", "Faça login para jogar online."); return; }
      user.getIdToken(false)
        .addOnSuccessListener(result -> sendTokenResult(true, result.getToken(), ""))
        .addOnFailureListener(error -> sendTokenResult(false, "", friendlyError(error)));
    }

    @JavascriptInterface public void logout() {
      auth.signOut();
      sendResult(true, "Você saiu da sua conta.", null);
    }
  }

  @Override protected void onDestroy() {
    if (webView != null) {
      webView.removeJavascriptInterface("SinucaFirebase");
      webView.stopLoading();
      webView.loadUrl("about:blank");
      webView.destroy();
      webView = null;
    }
    super.onDestroy();
  }

  @Override public void onBackPressed() {
    if (webView != null && webView.canGoBack()) webView.goBack();
    else super.onBackPressed();
  }
}