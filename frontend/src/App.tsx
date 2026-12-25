import { RouterProvider } from "@tanstack/react-router";
import { router } from "./router";
import { ChristmasSnowfall } from "@/components/seasonal/ChristmasSnowfall";



export default function App() {
  return (
    <>
      <ChristmasSnowfall />
      <RouterProvider router={router} />
    </>
  );
}