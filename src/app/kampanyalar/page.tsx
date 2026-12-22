import { redirect } from "next/navigation";

/** No list page of its own: "Fırsatlar" is the homepage's campaign section. */
export default function KampanyalarPage() {
  redirect("/#kampanyalar");
}
