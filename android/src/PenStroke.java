package app.planboard.offline;

import java.util.Arrays;

/** Physical view pixels. Only measured points and their interpolated curve are exported. */
final class PenStroke {
    private final float density;
    private float[] samples = new float[128];
    private float[] path = new float[256];
    private int count, size, stable;
    private long lastTime, interval;
    private boolean ended;

    PenStroke(float density) { this.density = density; }

    void sample(float x, float y, long time) {
        if (ended || !Float.isFinite(x) || !Float.isFinite(y)) return;
        if (count > 0) {
            double distance = Math.hypot(x - samples[count-2], y - samples[count-1]);
            if (distance < .15 || (x == 0 && y == 0 && distance > 12 * density)) return;
        }
        interval = time - lastTime;
        lastTime = time;
        if (count == samples.length) samples = Arrays.copyOf(samples, count * 2);
        samples[count++] = x;
        samples[count++] = y;
        // Only the newest segment can change when the next sample arrives.
        size = stable;
        if (count == 2) add(x, y);
        if (count >= 6) curve(count - 6);
        stable = size;
        if (count >= 4) curve(count - 4);
    }

    void end(float x, float y, long time) {
        if (count > 0 && Math.hypot(x - samples[count-2], y - samples[count-1]) <= 12 * density)
            sample(x, y, time);
        ended = true;
        stable = size;
    }

    int size() { return size; }
    int stable() { return stable; }
    float at(int i) { return path[i]; }

    private void add(float x, float y) {
        if (size == path.length) path = Arrays.copyOf(path, size * 2);
        path[size++] = x;
        path[size++] = y;
    }

    // Cubic Hermite segment with tangents bisecting adjacent directions. At sharp
    // corners keep the incoming and outgoing directions independent.
    private void curve(int i) {
        float x = samples[i], y = samples[i+1], dx = samples[i+2]-x, dy = samples[i+3]-y;
        float length = (float)Math.hypot(dx, dy);
        float ax = dx, ay = dy, bx = dx, by = dy;
        if (i >= 2) {
            float u = x-samples[i-2], v = y-samples[i-1];
            float ratio = length / (float)Math.hypot(u, v);
            if ((u*dx + v*dy)*ratio > .35f*length*length) {
                ax = (dx + u*ratio) * .5f;
                ay = (dy + v*ratio) * .5f;
            }
        }
        if (i+5 < count) {
            float u = samples[i+4]-samples[i+2], v = samples[i+5]-samples[i+3];
            float ratio = length / (float)Math.hypot(u, v);
            if ((u*dx + v*dy)*ratio > .35f*length*length) {
                bx = (dx + u*ratio) * .5f;
                by = (dy + v*ratio) * .5f;
            }
        }
        // Bound the flattening error in physical pixels. Straight runs add no samples.
        float bend = (float)(Math.hypot(ax-dx, ay-dy) + Math.hypot(bx-dx, by-dy));
        int steps = Math.min(24, (int)Math.ceil(Math.sqrt(2.5f*bend)));
        for (int k = 1; k < steps; k++) {
            float t = (float)k/steps, f = t*(1-t);
            add(x + t*dx + f*((1-t)*(ax-dx) - t*(bx-dx)),
                y + t*dy + f*((1-t)*(ay-dy) - t*(by-dy)));
        }
        add(samples[i+2], samples[i+3]);
    }

    // Temporary extension along a steady tangent, at most 7 ms and 8 dp.
    // Stops, direction changes and lifts revoke it without modifying the path.
    float prediction(long now) {
        if (ended || count < 6 || interval <= 0 || interval > 24 || now - lastTime >= 24) return 0;
        float u = samples[count-4]-samples[count-6], v = samples[count-3]-samples[count-5];
        float dx = samples[count-2]-samples[count-4], dy = samples[count-1]-samples[count-3];
        float length = (float)Math.hypot(dx, dy);
        if (u*dx + v*dy < .94f * length * Math.hypot(u, v)) return 0;
        float fade = Math.min(1f, (24 - (now - lastTime)) / 12f);
        return fade * Math.min(8 * density / length, Math.min(1.5f, 7f/interval));
    }

    float vx() { return samples[count-2] - samples[count-4]; }
    float vy() { return samples[count-1] - samples[count-3]; }

    String export(float scale) {
        StringBuilder out = new StringBuilder(size * 8).append('[');
        for (int i = 0; i < size; i++) {
            if (i != 0) out.append(',');
            out.append(path[i] / scale);
        }
        return out.append(']').toString();
    }
}
