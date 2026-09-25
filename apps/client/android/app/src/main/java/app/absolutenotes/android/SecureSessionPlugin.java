package app.absolutenotes.android;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Stores only an opaque session token. Encryption keys never leave Android Keystore. */
@CapacitorPlugin(name = "SecureSession")
public class SecureSessionPlugin extends Plugin {
    private static final String ALIAS = "absolute-notes-session";

    private SharedPreferences preferences() {
        return getContext().getSharedPreferences("secure_session", Context.MODE_PRIVATE);
    }

    private SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(ALIAS)) return (SecretKey) store.getKey(ALIAS, null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build());
        return generator.generateKey();
    }

    @PluginMethod
    public synchronized void set(PluginCall call) {
        String token = call.getString("token");
        if (token == null || token.length() > 512) { call.reject("Invalid session token."); return; }
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key());
            byte[] encrypted = cipher.doFinal(token.getBytes(StandardCharsets.UTF_8));
            byte[] iv = cipher.getIV();
            byte[] stored = ByteBuffer.allocate(1 + iv.length + encrypted.length).put((byte) iv.length).put(iv).put(encrypted).array();
            if (!preferences().edit().putString("token", Base64.encodeToString(stored, Base64.NO_WRAP)).commit()) {
                call.reject("Could not save the session."); return;
            }
            call.resolve();
        } catch (Exception error) { call.reject("Could not securely save the session."); }
    }

    @PluginMethod
    public synchronized void get(PluginCall call) {
        String stored = preferences().getString("token", null);
        if (stored == null) { call.resolve(new JSObject()); return; }
        try {
            ByteBuffer buffer = ByteBuffer.wrap(Base64.decode(stored, Base64.NO_WRAP));
            int length = buffer.get() & 0xff;
            if (length != 12 || buffer.remaining() <= length) throw new IllegalStateException("Invalid stored token");
            byte[] iv = new byte[length]; buffer.get(iv);
            byte[] encrypted = new byte[buffer.remaining()]; buffer.get(encrypted);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, iv));
            JSObject result = new JSObject();
            result.put("token", new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8));
            call.resolve(result);
        } catch (Exception error) {
            // A restored or invalidated key requires sign-in, not a blocked notebook.
            preferences().edit().remove("token").commit();
            call.resolve(new JSObject());
        }
    }

    @PluginMethod
    public synchronized void clear(PluginCall call) {
        if (preferences().edit().remove("token").commit()) call.resolve();
        else call.reject("Could not clear the session.");
    }
}
