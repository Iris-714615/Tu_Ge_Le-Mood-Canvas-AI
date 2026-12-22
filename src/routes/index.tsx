import { createFileRoute } from "@tanstack/react-router";
import { Sketchbook } from "../Sketchbook";
export const Route = createFileRoute("/")({ component: Sketchbook });
