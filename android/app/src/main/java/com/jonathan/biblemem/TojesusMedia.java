package com.jonathan.biblemem;

// ============================================================================
// TojesusMedia — tojesus 폴더의 오디오를 재생 엔진에 흘려보낸다 (복사하지 않는다)
// ============================================================================
// 성경 오디오·예언의신 오디오·설교·매일찬양 곡(v5.30.0)은 앱 안에 담지 않는다. 재생 엔진(player.html)이
//   <audio src="/_tojesus_/a_bible/개역한글/01_창세기/001.mp3">
// 처럼 부르면, 여기서 그 파일을 tojesus 연결(TojesusLink — 고른 폴더 또는 자동으로 찾은 폴더)에서 열어 넘긴다.
//
//  · 건너뛰기(Range: bytes=…) 를 받는다 — 한 시간짜리 설교의 중간으로 바로 간다. 통째로 읽지 않는다
//  · Capacitor 의 content:// 다리(convertFileSrc)는 삼성 태블릿에서 알맹이가 오지 않았다(찬미가 실측).
//    크기·범위를 우리가 직접 적어 넘기므로 그 다리를 쓰지 않는다
//  · tojesus 밖으로 나가는 경로(..)는 막고, 읽기만 한다
//  · /_praiselink_/<위치 번호>/… 는 매일찬양 「위치 등록」 곡 — 등록된 위치 아래만 연다(PraiseLink)
// ============================================================================

import android.content.Context;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class TojesusMedia {

    private TojesusMedia() {}

    static final String PREFIX = "/_tojesus_/";
    private static final Pattern RANGE = Pattern.compile("bytes=(\\d*)-(\\d*)");

    /** 우리 주소면 응답을, 아니면 null(다른 길에 맡긴다) */
    static WebResourceResponse serve(Context c, WebResourceRequest req) {
        String path = req.getUrl().getEncodedPath();
        if (path == null) return null;
        // 매일찬양 「위치 등록」 곡 — /_praiselink_/<위치 번호>/<상대 경로> (PraiseLink, v5.30.0)
        boolean link = path.startsWith(PraiseLink.PREFIX);
        if (!link && !path.startsWith(PREFIX)) return null;
        StringBuilder rel = new StringBuilder();
        for (String seg : path.substring(link ? PraiseLink.PREFIX.length() : PREFIX.length()).split("/")) {
            String s = Uri.decode(seg);
            // 풀린 조각 안에 / 가 있으면(%2F) 「..」 검사를 비켜 간다 — 그런 조각은 아예 받지 않는다
            if (s.isEmpty() || s.equals(".") || s.equals("..") || s.indexOf('/') >= 0 || s.indexOf('\\') >= 0 || s.indexOf('\0') >= 0) return fail(400, "Bad Request");
            if (rel.length() > 0) rel.append('/');
            rel.append(s);
        }
        if (rel.length() == 0) return fail(404, "Not Found");
        ParcelFileDescriptor pfd = null;
        // 연결은 TojesusLink 한 곳 — 고른 폴더(SAF)가 먼저, 없으면 자동으로 찾은 폴더(파일 길)
        String way = link ? "link" : TojesusLink.way(c);
        if (way == null) return fail(404, "Not Found", rel.toString(), header(req, "Range"), null);
        try {
            if (link) {
                String r = rel.toString();
                int slash = r.indexOf('/');
                if (slash <= 0) return fail(404, "Not Found");
                pfd = PraiseLink.open(c, r.substring(0, slash), r.substring(slash + 1));
            } else if ("auto".equals(way)) {
                File f = TojesusLink.child(TojesusLink.autoRoot(c), rel.toString());
                if (!f.isFile()) return fail(404, "Not Found", rel.toString(), header(req, "Range"), null);
                pfd = ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY);
            } else {
                Uri doc = DocumentsContract.buildDocumentUriUsingTree(TojesusLink.pickedTree(c), TojesusLink.pickedRoot(c) + "/" + rel);
                pfd = c.getContentResolver().openFileDescriptor(doc, "r");
            }
            if (pfd == null) return fail(404, "Not Found", rel.toString(), header(req, "Range"), null);
            long size = pfd.getStatSize();
            long start = 0, end = size - 1;
            boolean partial = false;
            String range = header(req, "Range");
            if (range != null && size > 0) {
                Matcher m = RANGE.matcher(range.trim());
                if (m.matches() && m.group(1).length() <= 18 && m.group(2).length() <= 18) {   // 터무니없는 숫자는 범위 없이 통째로
                    if (!m.group(1).isEmpty()) {
                        start = Long.parseLong(m.group(1));
                        if (!m.group(2).isEmpty()) end = Math.min(Long.parseLong(m.group(2)), size - 1);
                    } else if (!m.group(2).isEmpty()) {          // bytes=-500 — 끝에서 500바이트
                        start = Math.max(0, size - Long.parseLong(m.group(2)));
                    }
                    if (start > end || start >= size) {
                        android.util.Log.w(TAG, "범위 밖 요청 416 · " + rel + " · Range " + range + " · 크기 " + size);
                        pfd.close();
                        Map<String, String> h = new HashMap<>();
                        h.put("Content-Range", "bytes */" + size);
                        return new WebResourceResponse(mime(rel.toString()), null, 416, "Range Not Satisfiable", h, new ByteArrayInputStream(new byte[0]));
                    }
                    partial = true;
                }
            }
            FileInputStream fis = new ParcelFileDescriptor.AutoCloseInputStream(pfd);
            pfd = null;   // 이제 fis 가 닫는다
            if (start > 0) {
                try { fis.getChannel().position(start); }
                catch (Exception e) { try { fis.close(); } catch (IOException ignored) { /* 닫기 실패는 할 일이 없다 */ } return fail(416, "Range Not Satisfiable", rel.toString(), header(req, "Range"), e); }
            }
            long len = size >= 0 ? end - start + 1 : -1;
            Map<String, String> h = new HashMap<>();
            if (size >= 0) h.put("Accept-Ranges", "bytes");   // 크기를 모르면 건너뛰기를 약속하지 않는다
            h.put("Cache-Control", "no-store");
            if (len >= 0) h.put("Content-Length", String.valueOf(len));
            if (partial) h.put("Content-Range", "bytes " + start + "-" + end + "/" + size);
            // 중간부터 달라는 요청(재생 중 이어 받기)은 남긴다 — 끊김과 맞춰 보려고. 진단 화면 「앱 로그」가 이 이름표는 모두 보인다
            if (start > 0) android.util.Log.i(TAG, "이어 주기 " + start + "-" + end + "/" + size + " · " + rel);
            InputStream body = len >= 0 ? new Bounded(fis, len, start) : fis;
            return new WebResourceResponse(mime(rel.toString()), null, partial ? 206 : 200, partial ? "Partial Content" : "OK", h, body);
        } catch (Exception e) {
            if (pfd != null) { try { pfd.close(); } catch (IOException ignored) { /* 닫기 실패는 할 일이 없다 */ } }
            return fail(404, "Not Found", rel.toString(), header(req, "Range"), e);
        }
    }

    private static String header(WebResourceRequest req, String name) {
        Map<String, String> h = req.getRequestHeaders();
        if (h == null) return null;
        for (Map.Entry<String, String> e : h.entrySet()) if (name.equalsIgnoreCase(e.getKey())) return e.getValue();
        return null;
    }

    private static String mime(String rel) {
        String n = rel.toLowerCase(Locale.ROOT);
        if (n.endsWith(".mp3")) return "audio/mpeg";
        if (n.endsWith(".m4a") || n.endsWith(".aac") || n.endsWith(".m4b")) return "audio/mp4";
        if (n.endsWith(".ogg") || n.endsWith(".opus")) return "audio/ogg";
        if (n.endsWith(".wav")) return "audio/wav";
        if (n.endsWith(".flac")) return "audio/flac";
        return "application/octet-stream";
    }

    private static final String TAG = "TojesusMedia";

    /** 실패를 까닭과 함께 로그에 남긴다 — 진단 화면 「앱 로그」에 보인다 (v4.33.7: S45 Pro 말씀듣기가 중간에 끊긴 까닭을 가리려고) */
    private static WebResourceResponse fail(int code, String why, String rel, String range, Throwable e) {
        android.util.Log.w(TAG, "음원을 주지 못함 " + code + " " + why + " · " + rel + " · Range " + range
                + (e != null ? " · " + e.getClass().getSimpleName() + ": " + e.getMessage() : ""));
        return fail(code, why);
    }

    private static WebResourceResponse fail(int code, String why) {
        return new WebResourceResponse("text/plain", "utf-8", code, why, new HashMap<>(), new ByteArrayInputStream(new byte[0]));
    }

    /** 범위만큼만 읽게 막는 통로 */
    private static final class Bounded extends FilterInputStream {
        private long left;
        private final long start;
        private boolean fresh = true;   // 아직 아무것도 읽거나 건너뛰지 않았다

        Bounded(InputStream in, long len, long start) { super(in); left = len; this.start = start; }

        @Override public int read() throws IOException {
            fresh = false;
            if (left <= 0) return -1;
            int c = super.read();
            if (c >= 0) left--;
            return c;
        }

        @Override public int read(byte[] b, int off, int len) throws IOException {
            fresh = false;
            if (left <= 0) return -1;
            int n;
            try { n = super.read(b, off, (int) Math.min(len, left)); }
            catch (IOException e) { android.util.Log.w(TAG, "음원 읽다가 실패 · 남은 " + left + "바이트 · " + e); throw e; }
            if (n > 0) left -= n;
            return n;
        }

        // WebView(적어도 134·159)는 Range 요청이면 스스로도 범위를 적용한다 — available() 로 크기를 재고 시작 자리만큼 skip() 한다
        //   (v6.16.0, 2026-12-17 에뮬레이터 실측). 우리는 이미 시작 자리로 옮겨 두었으므로 그대로 두면 「크기 1024 에서
        //   5000 번째부터」가 되어 net::ERR_FAILED — 중간에서 시작하는 요청이 모두 실패해 긴 음원이 16MB 근처에서 끊기고
        //   (시대의 소망 15장) 이어 듣기·건너뛰기도 막혔다. 그래서 처음에는 「파일 처음부터 잰 크기」를 알려 주고, 시작 자리만큼의
        //   skip 은 건넌 척만 한다. 스스로 범위를 적용하지 않는 옛 WebView 는 이 둘을 부르지 않으므로 예전처럼 동작한다
        @Override public int available() throws IOException {
            if (fresh && start > 0) return (int) Math.min(Integer.MAX_VALUE, start + left);
            return (int) Math.min(super.available(), left);
        }

        @Override public long skip(long n) throws IOException {
            if (fresh && start > 0 && n == start) { fresh = false; return n; }
            fresh = false;
            long k = super.skip(Math.min(n, left));
            if (k > 0) left -= k;
            return k;
        }
    }
}
