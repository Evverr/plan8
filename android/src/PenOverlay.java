package app.planboard.offline;

import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.os.SystemClock;
import android.view.MotionEvent;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.util.ArrayList;

/** A transparent sibling of the WebView. Never consumes input or changes hit testing.
 * The page confirms a freehand gesture once, then Android paints without JS round trips. */
final class PenOverlay extends View {
    private final WebView web;
    private final float density;
    private final ArrayList<Trace> traces = new ArrayList<>();
    private boolean awaitingDraw;
    private Trace active;
    private int sequence;

    private final class Trace {
        final int id = ++sequence;
        final int pointer, width;
        final long started = SystemClock.uptimeMillis();
        final PenStroke ink = new PenStroke(density);
        final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        final Path path = new Path(), tail = new Path();
        int drawn;
        float scale;
        boolean finished, ready;

        Trace(int pointer, int width) {
            this.pointer = pointer;
            this.width = width;
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeCap(Paint.Cap.ROUND);
            paint.setStrokeJoin(Paint.Join.ROUND);
        }

        void draw(Canvas canvas) {
            if (scale == 0 || ink.size() < 2) return;
            if (drawn == 0) {
                path.moveTo(ink.at(0), ink.at(1));
                drawn = 2;
            }
            while (drawn < ink.stable()) {
                path.lineTo(ink.at(drawn), ink.at(drawn+1));
                drawn += 2;
            }
            if (drawn > 2) canvas.drawPath(path, paint);
            if (ink.size() == 2) canvas.drawPoint(ink.at(0), ink.at(1), paint);
            if (drawn == ink.size()) return;
            tail.rewind();
            tail.moveTo(ink.at(drawn-2), ink.at(drawn-1));
            for (int i = drawn; i < ink.size(); i += 2) tail.lineTo(ink.at(i), ink.at(i+1));
            float lead = ink.prediction(SystemClock.uptimeMillis());
            if (lead > 0) {
                tail.lineTo(ink.at(ink.size()-2) + ink.vx()*lead, ink.at(ink.size()-1) + ink.vy()*lead);
                postInvalidateOnAnimation();
            }
            canvas.drawPath(tail, paint);
        }
    }

    PenOverlay(WebView web) {
        super(web.getContext());
        this.web = web;
        density = getResources().getDisplayMetrics().density;
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        web.setOnTouchListener((view, event) -> {
            track(event);
            return false;
        });
        web.addJavascriptInterface(new Bridge(), "PlanPen");
    }

    private synchronized void track(MotionEvent event) {
        int action = event.getActionMasked(), i = event.getActionIndex();
        if (action == MotionEvent.ACTION_CANCEL || action == MotionEvent.ACTION_DOWN) discard(active);
        if ((action == MotionEvent.ACTION_DOWN || action == MotionEvent.ACTION_POINTER_DOWN)
                && event.getToolType(i) == MotionEvent.TOOL_TYPE_STYLUS && active == null) {
            // Under load fall back to WebView for the next stroke. Never evict
            // an older preview before the board has had a chance to draw it.
            if (traces.size() >= 12) return;
            active = new Trace(event.getPointerId(i), getWidth());
            traces.add(active);
            active.ink.sample(event.getX(i), event.getY(i), event.getEventTime());
            return;
        }
        Trace t = active;
        if (t == null) return;
        // Only a confirmed drawing needs a history. Don't trace long menu scrolls,
        // eraser passes or other tools when the page never claims this down.
        if (t.scale == 0 && SystemClock.uptimeMillis() - t.started > 160) { discard(t); return; }
        if (action == MotionEvent.ACTION_MOVE) {
            int index = event.findPointerIndex(t.pointer);
            if (index < 0) { discard(t); return; }
            for (int h = 0; h < event.getHistorySize(); h++)
                t.ink.sample(event.getHistoricalX(index, h), event.getHistoricalY(index, h), event.getHistoricalEventTime(h));
            t.ink.sample(event.getX(index), event.getY(index), event.getEventTime());
            if (t.ink.size() > 100000) { discard(t); return; }
        } else if ((action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_POINTER_UP)
                && event.getPointerId(i) == t.pointer) {
            if (t.scale == 0) { discard(t); return; }
            t.ink.end(event.getX(i), event.getY(i), event.getEventTime());
            t.finished = true;
            active = null;
            // Lost captures and page reloads must never leave a stroke painted over the UI.
            postDelayed(() -> discard(t), 750);
        }
        if (t.scale > 0) invalidate();
    }

    private synchronized void discard(Trace t) {
        if (t == null) return;
        if (active == t) active = null;
        if (traces.remove(t) && t.scale > 0) postInvalidate();
    }

    @Override protected synchronized void onDraw(Canvas canvas) {
        for (int i = 0; i < traces.size(); i++) traces.get(i).draw(canvas);
    }

    // The WebView draws first in the shared FrameLayout. Only retire strokes
    // whose visual state callback preceded this draw, never a newer stroke.
    void afterBoardDraw() {
        if (!awaitingDraw) return;
        awaitingDraw = false;
        synchronized (this) {
            for (int i = traces.size() - 1; i >= 0; i--) {
                if (traces.get(i).ready) traces.remove(i);
            }
        }
        postInvalidateOnAnimation();
    }

    @Override protected synchronized void onSizeChanged(int w, int h, int oldW, int oldH) {
        traces.clear();
        active = null;
    }

    public final class Bridge {
        @JavascriptInterface public int begin(float x, float y, float viewport, float width, int rgb) {
            if (!(viewport > 0 && width > 0 && width <= 512)) return 0;
            synchronized (PenOverlay.this) {
                Trace t = active;
                if (t == null || t.scale != 0 || t.ink.size() == 0) return 0;
                float scale = t.width / viewport;
                if (!(scale > 0) || !(Math.hypot(t.ink.at(0)/scale-x, t.ink.at(1)/scale-y) <= 2)) return 0;
                t.paint.setColor(0xff000000 | rgb);
                t.paint.setStrokeWidth(width * scale);
                t.scale = scale;
                postInvalidate();
                return t.id;
            }
        }

        @JavascriptInterface public String points(int id) {
            Trace completed = null;
            synchronized (PenOverlay.this) {
                for (Trace t : traces) if (t.id == id && t.scale > 0 && t.finished) completed = t;
            }
            return completed == null ? "" : completed.ink.export(completed.scale);
        }

        @JavascriptInterface public void release(int id, boolean committed) {
            web.post(() -> {
                if (!isAttachedToWindow()) return;
                Trace target = null;
                synchronized (PenOverlay.this) {
                    for (Trace t : traces) if (t.id == id) target = t;
                }
                if (target == null) return;
                final Trace t = target;
                if (!committed) { discard(t); return; }
                // A visual state callback only guarantees the NEXT WebView draw.
                web.postVisualStateCallback(id, new WebView.VisualStateCallback() {
                    @Override public void onComplete(long requestId) {
                        if (!isAttachedToWindow() || !traces.contains(t)) return;
                        t.ready = true;
                        awaitingDraw = true;
                        web.invalidate();
                        PenOverlay.this.invalidate();
                    }
                });
            });
        }
    }
}
