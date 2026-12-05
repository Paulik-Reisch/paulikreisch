export type SudokuMode = 'easy' | 'medium' | 'hard' | 'diagonal';

const SIDE = 9;
const CELL_COUNT = SIDE * SIDE;
const ALL_DIGITS = 0b1111111110;
const ROWS = Array.from({ length: SIDE }, (_, row) =>
  Array.from({ length: SIDE }, (_, col) => row * SIDE + col));
const COLUMNS = Array.from({ length: SIDE }, (_, col) =>
  Array.from({ length: SIDE }, (_, row) => row * SIDE + col));
const BOXES = Array.from({ length: SIDE }, (_, box) =>
  Array.from({ length: SIDE }, (_, i) =>
    (Math.floor(box / 3) * 3 + Math.floor(i / 3)) * SIDE + (box % 3) * 3 + i % 3));
const CLASSIC_UNITS = [...ROWS, ...COLUMNS, ...BOXES];
const DIAGONAL_UNITS = [
  ...CLASSIC_UNITS,
  Array.from({ length: SIDE }, (_, i) => i * (SIDE + 1)),
  Array.from({ length: SIDE }, (_, i) => (i + 1) * (SIDE - 1)),
];

function makeTopology(units: number[][]) {
  const links: number[][] = Array.from({ length: CELL_COUNT }, () => []);
  for (const [unitIndex, cells] of units.entries()) {
    for (const cell of cells) links[cell].push(unitIndex);
  }
  return { units, links };
}

const CLASSIC = makeTopology(CLASSIC_UNITS);
const DIAGONAL = makeTopology(DIAGONAL_UNITS);

function makeState(input: readonly number[], mode: SudokuMode) {
  if (input.length !== CELL_COUNT) return null;
  const { units, links } = mode === 'diagonal' ? DIAGONAL : CLASSIC;
  const board = [...input];
  const masks = Array<number>(units.length).fill(0);
  for (let cell = 0; cell < CELL_COUNT; cell++) {
    const digit = board[cell];
    if (!Number.isInteger(digit) || digit < 0 || digit > SIDE) return null;
    if (digit === 0) continue;
    const mask = 1 << digit;
    for (const unit of links[cell]) {
      if (masks[unit] & mask) return null;
      masks[unit] |= mask;
    }
  }
  return { board, masks, units, links };
}

type State = NonNullable<ReturnType<typeof makeState>>;

function candidates(state: State, cell: number): number {
  let mask = ALL_DIGITS;
  for (const link of state.links[cell]) mask &= ~state.masks[link];
  return mask;
}

function place(state: State, cell: number, bit: number) {
  state.board[cell] = 31 - Math.clz32(bit);
  for (const link of state.links[cell]) state.masks[link] |= bit;
}

function remove(state: State, cell: number, bit: number) {
  state.board[cell] = 0;
  for (const link of state.links[cell]) state.masks[link] &= ~bit;
}

function bitCount(bits: number): number {
  let count = 0;
  for (; bits !== 0; bits &= bits - 1) count++;
  return count;
}

/** Count as 0, 1, or 2 (meaning two or more). Invalid boards have no solutions. */
export function countSudokuSolutions(input: readonly number[], mode: SudokuMode): 0 | 1 | 2 {
  const state = makeState(input, mode);
  if (!state) return 0;

  function search(state: State): 0 | 1 | 2 {
    let pick = -1;
    let choices = 0;
    let fewest = SIDE + 1;
    for (let cell = 0; cell < CELL_COUNT; cell++) {
      if (state.board[cell] !== 0) continue;
      const mask = candidates(state, cell);
      const count = bitCount(mask);
      if (count === 0) return 0;
      if (count < fewest) {
        pick = cell;
        choices = mask;
        fewest = count;
        if (count === 1) break;
      }
    }
    if (pick < 0) return 1;

    let found = 0;
    while (choices) {
      const bit = choices & -choices;
      choices ^= bit;
      place(state, pick, bit);
      found += search(state);
      remove(state, pick, bit);
      if (found >= 2) return 2;
    }
    return found === 0 ? 0 : 1;
  }

  return search(state);
}

/**
 * Technique tiers for uniquely solvable template boards:
 * - easy: every remaining cell can be filled by naked singles;
 * - medium: hidden singles are necessary, and those plus naked singles solve it;
 * - hard: the singles solver stalls, so additional deductions are needed.
 * This grades by techniques, not an estimated solve time or an exhaustive
 * catalogue of advanced Sudoku strategies.
 */
export function rateSudoku(
  input: readonly number[],
  mode: SudokuMode,
): 'easy' | 'medium' | 'hard' | null {
  const state = makeState(input, mode);
  if (!state) return null;
  let usedHiddenSingle = false;

  while (true) {
    let empty = 0;
    let resolved = false;
    const open = Array<number>(CELL_COUNT).fill(0);
    for (let cell = 0; cell < CELL_COUNT; cell++) {
      if (state.board[cell] !== 0) continue;
      empty++;
      const mask = candidates(state, cell);
      if (!mask) return null;
      if (bitCount(mask) === 1) {
        place(state, cell, mask);
        resolved = true;
        break;
      }
      open[cell] = mask;
    }
    if (resolved) continue;
    if (empty === 0) return usedHiddenSingle ? 'medium' : 'easy';

    for (const [unitIndex, unit] of state.units.entries()) {
      for (let remaining = ALL_DIGITS & ~state.masks[unitIndex]; remaining;) {
        const bit = remaining & -remaining;
        remaining ^= bit;
        let target = -1;
        let positions = 0;
        for (const cell of unit) {
          if (!(open[cell] & bit)) continue;
          target = cell;
          if (++positions === 2) break;
        }
        if (positions === 0) return null;
        if (positions === 1) {
          place(state, target, bit);
          usedHiddenSingle = true;
          resolved = true;
          break;
        }
      }
      if (resolved) break;
    }
    if (!resolved) return 'hard';
  }
}
