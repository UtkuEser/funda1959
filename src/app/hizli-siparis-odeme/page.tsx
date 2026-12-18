import { redirect } from "next/navigation";

// payment is part of the one-page checkout now (2026-12); old links land there
export default function OdemePage() {
  redirect("/checkout");
}
