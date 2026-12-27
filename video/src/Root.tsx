import { Composition, Series } from "remotion";
import { DEVICES, type DeviceId } from "./app/devices";
import { SCENES } from "./scenes";

const ids: DeviceId[] = ["phone", "ipad", "laptop"];
const total = SCENES.reduce((s, x) => s + x.duration, 0);

const Explainer: React.FC<{ device: DeviceId }> = ({ device }) => (
  <Series>
    {SCENES.map((s) => (
      <Series.Sequence key={s.id} durationInFrames={s.duration} name={s.id}>
        {s.render(DEVICES[device])}
      </Series.Sequence>
    ))}
  </Series>
);

const One: React.FC<{ device: DeviceId; scene: string }> = ({
  device,
  scene,
}) => <>{SCENES.find((s) => s.id === scene)!.render(DEVICES[device])}</>;

export const RemotionRoot: React.FC = () => (
  <>
    {ids.map((d) => (
      <Composition
        key={d}
        id={`RecallExplainer-${d}`}
        component={Explainer}
        durationInFrames={total}
        fps={30}
        width={DEVICES[d].width}
        height={DEVICES[d].height}
        defaultProps={{ device: d }}
      />
    ))}
    {ids.flatMap((d) =>
      SCENES.map((s) => (
        <Composition
          key={`${s.id}-${d}`}
          id={`S-${s.id}-${d}`}
          component={One}
          durationInFrames={s.duration}
          fps={30}
          width={DEVICES[d].width}
          height={DEVICES[d].height}
          defaultProps={{ device: d, scene: s.id }}
        />
      )),
    )}
  </>
);
