/**
 * g-writer-move (built Dec 4, 2026): the Holding refresh reads the other analysts in the book and, after its save,
 * proposes moving a holding that none of its own playbooks fits to the analyst whose playbook does (`propose_move`).
 * Each old text, then the new.
 */
export const WRITER_MOVE_HELD: ReadonlyArray<readonly [string, string]> = [
  [
    "carrying every field; after the save, edit_triggers. Start from",
    "carrying every field; after the save, edit_triggers, and propose_move when the stock belongs with another analyst. Start from",
  ],
  ["your opinion answers two more questions:", "your opinion answers three more questions:"],
  [
    "A brief that asks for a new playbook is one more piece of evidence; the choice is yours.",
    "A brief that asks for a new playbook is one more piece of evidence; the choice is yours.\n- Is it still this analyst's stock? When none of your playbooks fits it and one of another analyst's does (the other analysts are listed with their strategies and playbooks), say in your note which analyst and which playbook it belongs with, and why. Write where it belongs, not that you moved it or proposed a move: the note is saved before the move is proposed, and it has to stay true whatever comes of it. After the save, propose the move with propose_move: the owner approves or rejects it, and your note is the reason on the proposed move. Until the owner approves, the stock stays yours.",
  ],
];

const apply = (pairs: ReadonlyArray<readonly [string, string]>) => (text: string) => pairs.reduce((t, [was, is]) => t.split(was).join(is), text);

/** The Holding refresh's own text as it reads since g-writer-move. */
export const withWriterMoveHeld = apply(WRITER_MOVE_HELD);
