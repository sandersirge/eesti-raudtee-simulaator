import { faceOutwards, shareVertices } from './land-builder';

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

describe('faceOutwards', () => {
  it('turns round only the triangles wound against their normals', () => {
    const up = [0, 1, 0, 0, 1, 0, 0, 1, 0];
    const colors = [1, 1, 1, 2, 2, 2, 3, 3, 3];
    const good = [0, 0, 0, 0, 0, 1, 1, 0, 0];
    const kept = [...good];
    faceOutwards(kept, [...up], [...colors]);
    expect(kept).toEqual(good);

    const wrong = [0, 0, 0, 1, 0, 0, 0, 0, 1];
    const swapped = [...colors];
    faceOutwards(wrong, [...up], swapped);
    expect(wrong).toEqual(good);
    expect(swapped).toEqual([1, 1, 1, 3, 3, 3, 2, 2, 2]);
  });
});
