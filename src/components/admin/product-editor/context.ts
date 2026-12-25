"use client";

import { createContext, useContext } from "react";
import type { BranchId } from "@/lib/catalog/types";
import type { EditorErrors, EditorField, EditorFields, EditorMeta, EditorSupport } from "@/lib/catalog/editor-fields";
import type { EditorTab } from "@/lib/catalog/editor-words";
import type { ProductTag } from "@/lib/catalog/tags";

export type EditorCampaign = {
  id: string;
  title: string;
  /** "Aktif", "Planlandı", "Süresi Doldu", "Pasif" */
  status: string;
  running: boolean;
  /** what belonging to it does for the product */
  note: string;
  /** how many products it covers as stored; 0: its page shows its own list */
  chosen: number;
};

/** What the screen needs besides the product; it doesn't change while the screen is open. */
export type EditorData = {
  branches: { id: BranchId; name: string }[];
  campaigns: EditorCampaign[];
  /** the names of the other products on the site (two with one name get their category in the search title) */
  otherNames: string[];
};

export type EditorChange = Partial<EditorFields> | ((draft: EditorFields) => Partial<EditorFields>);

export type Editor = {
  data: EditorData;
  /** null: a product that isn't saved yet */
  meta: EditorMeta | null;
  support: EditorSupport;
  /** as it is stored */
  base: EditorFields;
  /** as it is on the screen */
  draft: EditorFields;
  errors: EditorErrors;
  /** a function when the answer comes later (an upload): it gets the draft of that moment */
  change: (fields: EditorChange) => void;
  /** nothing can be changed now: nothing can be stored here, or a save is running */
  frozen: boolean;
  /** this field can't be changed now: `frozen`, or its migration is missing */
  locked: (field: EditorField) => boolean;
  /** something typed or running that can't be saved as it is ("price:adet"); null clears it */
  hold: (key: string, message: string | null) => void;
  /** counts the times the screen took over stored values: inputs with their own text start again */
  revision: number;
  openTab: (tab: EditorTab) => void;
  tags: ProductTag[];
  setTags: (tags: ProductTag[]) => void;
  photoUrl: (id: string) => string | null;
  addPhoto: (id: string, url: string) => void;
};

export const EditorContext = createContext<Editor | null>(null);

export function useEditor(): Editor {
  const editor = useContext(EditorContext);
  if (!editor) throw new Error("useEditor: no product editor around");
  return editor;
}
