package app.planboard.offline;

/** Run on a plain JDK. No device, network or board fixtures needed. */
public final class PenStrokeTest {
    private static void check(boolean ok, String reason) {
        if (!ok) throw new AssertionError(reason);
    }

    public static void main(String[] args) {
        PenStroke line = new PenStroke(2);
        line.sample(10, 20, 0);
        line.sample(50, 20, 4);
        line.sample(90, 20, 8);
        check(line.prediction(9) * line.vx() == 16, "bounded prediction");
        check(line.prediction(40) == 0, "no prediction at rest");
        line.sample(90, 60, 12);
        check(line.prediction(13) == 0, "corner");
        line.end(0, 0, 16);
        check(line.export(2).equals("[5.0,10.0,25.0,10.0,45.0,10.0,45.0,30.0]"), "right angle and bad lift");

        PenStroke fast = new PenStroke(1);
        for (int i = 0; i < 10; i++) fast.sample(10+i*4, 18, i*8);
        check(fast.prediction(72) > 0, "steady motion");
        String real = fast.export(1);
        fast.end(46, 18, 74);
        check(fast.prediction(74) == 0 && fast.export(1).equals(real), "never save prediction");

        PenStroke arc = new PenStroke(2);
        int[][] xy = {{450,225},{458,178},{484,141},{520,130},{556,141},{582,178},{590,225}};
        int index = 0;
        for (int[] pair : xy) {
            arc.sample(pair[0]*2, pair[1]*2, index++*8);
            check(arc.at(arc.size()-2) == pair[0]*2 && arc.at(arc.size()-1) == pair[1]*2, "live tip");
        }
        String live = arc.export(2);
        arc.end(590*2, 225*2, 60);
        check(arc.stable() == arc.size() && arc.export(2).equals(live), "no jump");
        check(arc.size() > 14, "arc interpolated");
        for (int i = 2; i < arc.size(); i += 2) check(arc.at(i) >= arc.at(i-2), "no loops");
        for (int[] pair : xy) check(live.contains(pair[0]+".0,"+pair[1]+".0"), "measured point retained");
        System.out.println(live);

        PenStroke longStroke = new PenStroke(1);
        for (int i = 0; i < 5000; i++) {
            longStroke.sample(50+i, 90, i*4);
            longStroke.sample(50+i, 90, i*4);
        }
        longStroke.end(5050, 90, 20000);
        check(longStroke.size() == 10002, "no duplicates or unnecessary points");
        PenStroke dot = new PenStroke(1);
        dot.sample(7, 9, 1);
        dot.end(7, 9, 3);
        check(dot.size() == 2 && dot.prediction(3) == 0, "tap");
    }
}
