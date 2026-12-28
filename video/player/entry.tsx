// The explainer, played live in the browser for Recall's guide page.
// It runs Recall's real screens with the video's scripted data, so it needs a page of its own
// (shown in a frame): the fixed clock and stand-in data would break the real app.
import "./static-base";
import "../src/setup";
import "../src/fonts";
import { Player, type PlayerRef } from "@remotion/player";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { AbsoluteFill, Series } from "remotion";
import { DEVICES, type DeviceId } from "../src/app/devices";
import { SCENES } from "../src/scenes";

const FPS = 30;
const total = SCENES.reduce((s, x) => s + x.duration, 0);

// Scenes mount two seconds early, hidden, so each opens already set up.
const PREMOUNT: React.CSSProperties = { display: "flex", opacity: 0 };

// The scenes are Recall's real screens, so they hold real links, radios and landmarks. In the
// player they are only pictures: inert keeps them out of the tab order and the accessibility tree,
// and keeps a click from following a link inside the frame. The player's own controls stay live.
const Explainer: React.FC<{ device: DeviceId }> = ({ device }) => (
  <AbsoluteFill inert>
    <Series>
      {SCENES.map((s) => (
        <Series.Sequence
          key={s.id}
          durationInFrames={s.duration}
          name={s.id}
          premountFor={2 * FPS}
          styleWhilePremounted={PREMOUNT}
        >
          {s.render(DEVICES[device])}
        </Series.Sequence>
      ))}
    </Series>
  </AbsoluteFill>
);

const params = new URLSearchParams(window.location.search);

/** The version that suits the frame it's shown in: phone when tall, laptop when wide. */
function pickDevice(): DeviceId {
  const forced = params.get("device");
  if (forced === "phone" || forced === "ipad" || forced === "laptop")
    return forced;
  const { innerWidth: w, innerHeight: h } = window;
  if (w / h < 0.9) return "phone";
  return w < 1200 && w / h < 1.5 ? "ipad" : "laptop";
}

function useViewport() {
  const [size, setSize] = useState({
    w: window.innerWidth,
    h: window.innerHeight,
  });
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return size;
}

const App: React.FC = () => {
  const { w, h } = useViewport();
  const [device, setDevice] = useState<DeviceId>(pickDevice);
  const ref = useRef<PlayerRef>(null);
  const frameAt = useRef(Math.round(Number(params.get("t") ?? 0) * FPS));

  // Turning a phone or resizing a window switches version and keeps the place.
  useEffect(() => {
    const next = pickDevice();
    if (next !== device) {
      frameAt.current = ref.current?.getCurrentFrame() ?? frameAt.current;
      setDevice(next);
    }
  }, [w, h, device]);

  useEffect(() => {
    (window as unknown as { player: PlayerRef | null }).player = ref.current;
  });

  const d = DEVICES[device];
  const width = Math.min(w, (h * d.width) / d.height);
  return (
    <Player
      key={device}
      ref={ref}
      component={Explainer}
      inputProps={{ device }}
      durationInFrames={total}
      fps={FPS}
      compositionWidth={d.width}
      compositionHeight={d.height}
      initialFrame={Math.min(total - 1, frameAt.current)}
      controls
      showVolumeControls={false}
      clickToPlay
      doubleClickToFullscreen
      allowFullscreen
      spaceKeyToPlayOrPause
      style={{ width, height: (width * d.height) / d.width }}
    />
  );
};

createRoot(document.getElementById("root")!).render(<App />);
