// The three versions of the video and the screen each one shows.
export type DeviceId = "phone" | "ipad" | "laptop";

export type DeviceSpec = {
  id: DeviceId;
  label: string;
  // Video frame
  width: number;
  height: number;
  // The app's CSS viewport inside the screen, and how much it is scaled up in the frame
  cssWidth: number;
  cssHeight: number;
  scale: number;
  // Where the screen sits in the frame
  screenTop: number;
  captions: "top" | "bottom";
};

export const DEVICES: Record<DeviceId, DeviceSpec> = {
  // A common Android width. Phones get bottom navigation and one column.
  phone: {
    id: "phone",
    label: "Phone",
    width: 1080,
    height: 1920,
    cssWidth: 400,
    cssHeight: 690,
    scale: 2.2,
    screenTop: 366,
    captions: "top",
  },
  // iPad Air held sideways (1180 × 820). Top navigation, side-by-side question, key hints.
  ipad: {
    id: "ipad",
    label: "iPad",
    width: 1440,
    height: 1080,
    cssWidth: 1180,
    cssHeight: 820,
    scale: 0.98,
    screenTop: 36,
    captions: "bottom",
  },
  // A laptop browser window.
  laptop: {
    id: "laptop",
    label: "Laptop",
    width: 1920,
    height: 1080,
    cssWidth: 1440,
    cssHeight: 730,
    scale: 1.15,
    screenTop: 36,
    captions: "bottom",
  },
};
