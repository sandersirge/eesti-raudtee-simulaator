import { shareVertices } from './land-builder';

describe('shareVertices', () => {
  it('stores a corner shared by two triangles once', () => {
    // A quad as two triangles: six corners, four of them different.
    const corners = [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ].flat();
    const normals = new Array(18).fill(0).map((_, k) => (k % 3 === 2 ? 1 : 0));
    const colors = new Array(18).fill(0.5);
    const shared = shareVertices(corners, normals, colors);
    expect(shared.positions.length).toBe(4 * 3);
    expect(Array.from(shared.index)).toEqual([0, 1, 2, 0, 2, 3]);
  });

  it('keeps corners apart when their normal or colour differs', () => {
    const corners = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    const normals = [0, 1, 0, 1, 0, 0, 0, 1, 0];
    const colors = [1, 1, 1, 1, 1, 1, 0, 0, 0];
    expect(shareVertices(corners, normals, colors).positions.length).toBe(3 * 3);
  });
});
