/**
 * A skin that a processor can draw. The app's skins model the plastic between
 * the pieces: 54 walls of up to 19 000 triangles each, 950 000 for one cube,
 * most of them inside where nobody sees them. A graphics card does that in 3 ms; without
 * one (services/graphics) every picture takes 60 ms and more, and a turn needs
 * several. The light one keeps the colours, the stickers and their shape, and
 * has plain black cubies.
 */

import type { Skin } from "@wodzik/cubecore/skin";

const made = new WeakMap<Skin, Skin>();

export function lightSkin(skin: Skin): Skin {
  const had = made.get(skin);
  if (had) return had;
  const { pieces: _walls, models: _models, ...rest } = skin;
  const { cornerRound: _round, kinds, finish, ...stickers } = skin.stickers;
  // The dome of a centre is cut finely as well; its size and thickness stay.
  const flat = kinds && (Object.fromEntries(Object.entries(kinds).map(([k, { dome: _dome, ...v }]) => [k, v])) as typeof kinds);
  // The UV coat mirrors a room: its shader is the dearest.
  const light: Skin = { ...rest, stickers: { ...stickers, ...(flat && { kinds: flat }), ...(finish && finish !== "uv" && { finish }) } };
  made.set(skin, light);
  return light;
}
