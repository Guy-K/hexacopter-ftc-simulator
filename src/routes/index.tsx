import { createFileRoute } from "@tanstack/react-router";
import SimulatorApp from "../components/simulator/SimulatorApp";

const description =
  "Interactive 3D hexacopter demonstrating actuator fault-tolerant control via directional residual analysis under wind disturbances.";

// The simulator draws with WebGL and runs its physics loop in the browser, so it is not server-rendered.
export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Hexacopter Fault-Tolerant Control" },
      { name: "description", content: description },
      { property: "og:title", content: "Hexacopter Fault-Tolerant Control" },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SimulatorApp,
});
