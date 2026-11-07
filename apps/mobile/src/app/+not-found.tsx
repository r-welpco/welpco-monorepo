import { Redirect } from "expo-router";

/** Unknown links land on the entry point, which picks the right home. */
export default function NotFound() {
  return <Redirect href="/" />;
}
