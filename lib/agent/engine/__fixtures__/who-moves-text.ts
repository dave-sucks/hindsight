/**
 * g-who-moves (built Dec 4, 2026): an agent that reviews a holding can send it to the Writer for a new playbook, and
 * propose moving it to another analyst as a card the owner answers (`propose_move`). Each old text, then the new.
 */
export const WHO_MOVES_MORNING: ReadonlyArray<readonly [string, string]> = [
  [
    "- On a stock we hold: propose a sale or a trim (`sell`), propose an add (`add`), change its triggers (`edit_triggers`), or leave it. You can raise a floor. Only the owner lowers one.\n",
    "- On a stock we hold: propose a sale or a trim (`sell`), propose an add (`add`), change its triggers (`edit_triggers`), or leave it. You can raise a floor. Only the owner lowers one. When it no longer behaves like the kind of stock its playbook is for, send it to the Writer (`dispatch_thesis_research`) and say which playbook fits it now and why; the Writer decides. When it belongs with another analyst, propose the move (`propose_move`): a card the owner answers.\n",
  ],
];

export const WHO_MOVES_MANAGER: ReadonlyArray<readonly [string, string]> = [
  [
    "send it to research with dispatch_thesis_research and say why in a note on the stock.\n",
    "send it to research with dispatch_thesis_research and say why in a note on the stock.\n- A holding traded on a playbook it no longer fits goes to research the same way: name the playbook you would put it on and why, and the Writer decides. A holding that belongs with another analyst, whose strategy and sizing fit it better, is a move: propose_move, with your note saying why. The owner answers it like a trade, and it counts as one of your proposals.\n",
  ],
  [
    "You write a note only on a stock you proposed a trade on or sent to research this run",
    "You write a note only on a stock you proposed a trade or a move on, or sent to research, this run",
  ],
];

export const WHO_MOVES_HELD: ReadonlyArray<readonly [string, string]> = [
  [
    "If it now behaves like another kind of stock, say so, and which of your playbooks it fits, or none. Only the owner moves it to another playbook; its triggers stay as they are until then.",
    "A holding is sold by its playbook's lines, so a stock managed by the rules of a kind of stock it no longer is gets sold at the wrong time. If it now behaves like another kind of stock, switch it: name the playbook it fits in setup_id, or NONE when none of yours does, and say why in your note. A brief that asks for a new playbook is one more piece of evidence; the choice is yours.",
  ],
  [
    "and most refreshes change none. Change one by its id,",
    "and most refreshes change none. A switch takes the old playbook's lines off and puts the new one's on, priced from today's chart; fit those to the stock as After the buy would. Change one by its id,",
  ],
];

const apply = (pairs: ReadonlyArray<readonly [string, string]>) => (text: string) => pairs.reduce((t, [was, is]) => t.split(was).join(is), text);

/** The morning run's own text as it reads since g-who-moves. */
export const withWhoMovesMorning = apply(WHO_MOVES_MORNING);
/** The Portfolio Manager's own text as it reads since g-who-moves. */
export const withWhoMovesManager = apply(WHO_MOVES_MANAGER);
/** The Holding refresh's own text as it reads since g-who-moves. */
export const withWhoMovesHeld = apply(WHO_MOVES_HELD);
