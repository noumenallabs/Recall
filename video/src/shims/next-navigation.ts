// Stand-in for next/navigation. Each screen sets the path it is drawn at with <ScreenPath>.
import { createContext, useContext } from "react";

export const PathContext = createContext("/");
const noop = () => undefined;
const router = {
  push: noop,
  replace: noop,
  refresh: noop,
  back: noop,
  forward: noop,
  prefetch: noop,
};

export const usePathname = () => useContext(PathContext);
export const useRouter = () => router;
export const useSearchParams = () => new URLSearchParams();
export const redirect = noop;
export const notFound = noop;
