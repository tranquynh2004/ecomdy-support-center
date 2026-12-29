import type { ChatEngine, PickedFile, SentAppeal } from './engine';

export function AppealCard(_props: { appeal: SentAppeal }) {
  return null;
}

export function AppealForm(_props: {
  engine: ChatEngine;
  itemId: number;
  accountId: string;
}) {
  return null;
}

export function FileList(_props: {
  files: PickedFile[];
  onRemove: (id: string) => void;
}) {
  return null;
}

export function FilePicker(_props: { onPick: (files: PickedFile[]) => void }) {
  return null;
}
