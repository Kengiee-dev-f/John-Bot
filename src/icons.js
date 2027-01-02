const { Buffer } = require("node:buffer");

const ICONS = {
  jb_shield_check: "iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAADLUlEQVR42u2dwW7jMAxETSP//8vuqUAQBGlcmyKH8+ay2B7aiPNIKxIlbxtCCCGEEEIIIYQQQtN1HMfx/K+jHs7Gv/tZRIRTLMLZ9D+DYwBDYLw3CIHp3jAExnuDEJjuDUM4G/9snOtcIRyz/ZNRK/4GAIjM5B2qQjhnu+JnGQ9A96ybVhWCbPeuCkG2e48jyHbvsQVZ4j3eICO8q0Lb2fLEHbgrMZECoONAJ4CQEZsWALh14XSKVWlLmLPxrzGo2tV8YHovEFbDsBN6bwEAACAAWPicdz6EcfVbQcb8iQpABUAAgAAAAQACAAQACAAQACAAuCZWA89r9SogFWChgTwCTMxXgwAAEjJfCQIASCr7KhAAQOIzXwECAEie8HWHAACSZ/vdm2ABwNh8ADA3HwDMzU8HYMpy8ArzK5aBqQDGmQ8AmA8A7uYDgLn5AJA4yQWARlma8XunHHPflc2/GwI38yUByNp7dzRfDoCsvXdX85cAcNdqYNbeewfzq1YBZSpA1t473ckiAJzJggxYJl9sJTMHuBMCzG8EQJYZd0wYV5hf/RiS+xp4BQIy/804u2T72YCfNbOj+ZWz/6UAfBP8qrd6VWZ+VlzaPQK+GUSHt3u7mS85B8gKkusdxnsno6ru0V9tfpfsb1kBVkPQ0fyxXwOzg33293ct+ys/195xcCteOVNhfqfSP2YS+J8g8tKKYgCyq8Cnv1Flfsfs37bCV8c6NWF0HmvZI4Ay3CMe+5Ts4fMLAkAVqI/DrjB41SrQdeI3/msgEgNgYhVQyH65CqACARdFMiGUGe+uFpTu2aVS+pkEop4AKFcBteynAqCeAChWAcXs37ZteyjT+xv0ysCq71W0fQRkHAitNL9t+5lSpncK8pR+hlHHw1dVgknNLHKrb5XBn9jFNPZ0MDeIDV4HWA3B5P5F2YWgVRBMb14dsQNXefxcfRdzzBbsnZnq1LI+Zi/grkcCdwUbQ8BdwcYQuF4XO7oN6861gKkta6P7Abg+xhyAO8zjplBjCBw6le3O5jks7lABLpjrdj7Bsin01eTf/3NaGSGEEEIIIYQQQgghhBBCCI3SDymNZOq06biLAAAAAElFTkSuQmCC",
  jb_user_round: "iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAACVElEQVR42u3cy3LjMAxE0RA1///LzjaricsRJQJ97jpxkegmwJf49QUAAAAAAAAAAAAAGMhK6/Dr9Xr9GpS1FgOEiZ5qhkX4bCMU8Z/5PRmgifDTs0ERPzsbFPGzTbASxf9fCr/ytzrwL2a9+6ZQP/9u6sRvVAnYubHzzv91N0kRP9sEY/cBrqzPk3cDa+rov1q0336vaxYoIz87E4wuARhqgFPTbccyMC4D7E7T08qAEqAEgAHAAGAAMAAYoDm71+LTjohbGuDUtXjHPQIlQAmYx640PfGGUFsD3H08e/fxMwMcNGIn3w1sbYA7rmtN/5i0fQbYaYKEL4ljroX/FPPK7wLaDyD1PmvdP3YSeLcYUy6GjFoF3CXKpFtBY++77ygJbgUHZ4OpH4d4IyhU+CgDpK3tGUAGyDWAN4ICDfDk7l13MyyiZ5thET7bCIvw2UZYhM82wkoR/hMRTmhDpAH+GvidgT65bSMM8GmAnwhsp7Yeb4BPgnlSILu2f3UM3smTqm59WZ0C1ml93aVfJUjPL/0e3co+XfwJBy8n97UE5Jxs8EQmqO5Bm1gSRhsg+UbOiS+PF/GzTVDdgqMcNDXA1O/rd5ngrixQRkR2v+uE0Y/n4lZGQXb/y+jPzgJl9GdnAe8EhsMADKD+J88DHssA6v8Z8VAClAAkc/k7ger+/nnAleXi1oci1f334xN1GARzADAAGAAMAAYAA+Aubt0HsEkkA4ABwAA4hi1782r9JrE2nKVUl4YSf09Mq1uDAQAAAAAAAAAAAAAAAAAAAAAAAADf88FE0CY4Vs0AAAAASUVORK5CYII=",
  jb_clock: "iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAC5UlEQVR42u2dS5bcMAwDh7z/nTubbPMybesDEFUHyIgkBFJWx/75AQAAAAAAAAAAAAAAAACAgVRKoJ/P5/N1cqoKAQQUOlkYRdGzxVAUPVsMReGzhVAUPlsIReGzhVAphX9SBIU1RArgbeJ3Jlp5bSME8DTBNxLrtFZ5ATgn03nt5Vh85aHKLRar3eN0vnaJq0nS/aPf1UfZ6sWfcPGiHGuTEB03uOEETfGzRVBqxU/4EYZSHpria7rBKSeoxOL/bz2n1qKQl3bZEalOYN8CVHabqwh2t4K+WXy4n8e+uej03a8wFLZy0IjAdAag7/vMA03as2l2f7YLtFJwcD5PfXL3g16em92f7QLN7s92AU4BnAKw/+Q2sEQA2L9vG2h2f7YLMAMwA2D/yW1gqwNg//p5pAXQAgABAAIABLB0AmUAPDcIvjkJ4AA4ACAAQACAAAABwNupGgEMEkGCEBBAuBtECuDbh1ST3QAHCHeDWAHUX9Jng3gHeHpnMUUIry9sJl0IKb/1e1eemQHC3QABLJoNXIdEBBDuBggg3A14TZzBkVH6NXFJP/16Euvu/Lz992kBB9tC5Aww9Rn6b0SwQigWr4pNftnzv2I/kZMVf+NIC5h+pbqr2CfyxgywwQ2cHLHVdwFusPfvSH0yBs7nqx3Vj8usy3NPVDW7/6IAbn8CZXrxV7ssp4BwtggAF/DY/VcdABFo5GObAJS+jjmh+LtOWLwmLuzYd7wFMA/o9X25U0CqCBTilnldfJoIVD6sKfXJmBQRKH1VtRSDnzpAKsZ+fAb4bXDT3EBV+FeGwDQRKLteOSTGtSU4xHf1GPhN0G5u4CLuckuWuhu4xVKuiVMSg/Pay30H3Uymc+FlBbCi3+9MsPLaxghgx9D39H/33l5DrAAmPQtQHlptztaOQnB4djH64QqFHygAZSE4Pq0cceN2Uwzut5axV67JRR8tgJXC4EetAAAAAAAAAAAAAAAAAODLH5FNBOKrDst6AAAAAElFTkSuQmCC",
  jb_paperclip: "iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAACzUlEQVR42u3dXW7kIBBFYYOy/y33PI1GGilJJ8ZQP99dQFxwbhV2QZrrIiIiIiIiIiIiIiIiIqKaGqbgn16v1+vtiRtjMEAj4FUNMYBfPKHJjDCA722EAXxvIwzgexthgt8zntIV4M5kv5OpT/99BtgIfwWQE89kgJsgnoCQsZE0usHfMfGRYmnxEhhtwt99ToQXw9EB/slMix7fBP98NThZCSb4vU0wwe9tgpKdwKht14hxzWrZH37z5Zv4dleBsnsBpz85s2jK/p8//64JIlWBMhVgF/xVkKIsVbNK9p949pMx7RrvlP33QGTfGp6yP26/Yce4p+w/C/90FZiyP17m7xz/lP3n4dsNTFRtqvxLGAOAH98Au9b/CodK2lWAVUCiwD9lsNZLQNeyzwDg9zYA+AkM8BWkO3Aiw//quU+9CE6Z3zPz2xkA/MYGAL+xAcBvbADwGxsA/De/PMDv8wncogJUhv9EP2CC3zv+CX7v+Cf7v+Cf4veOf4PeO3y+ENI/fL4Q0j98vhDSPf4LfO/5yjSDwGxsAfBUAfAYAnwHAZwDwGQB8BgCfAcBnAPAZAHwGAJ8BwGcA8BkAfAYAnwHAv67ruj4iTWKV/fxMY1QBmmY+A4DPAN3hM0Bz+OEMEOVKtjvws10rt90A0bPmycy3G6jsqwDgM0C494BV8DNeKxvyEoQTmbYinoxdzpBLwIlM+gzQCviWgCQZ8X9Mq2J0IihRT+AvrJ9Ay3yl/IgOOnvfwJEw8g5wJ0Mil9fs2Z+mAkQ0QeZ1P5wBsjVZHAptbIJqLeNwgb4LefckR42r7VfAzmpQZb1PUQF+M+FPZV2UONoZ4LdZt/NC6QrwQxtgRfndsZGT/YxAiuCjrsEOhTae6Cqng9IN4nQ1qHYsLO1gdhuh6h2D6Qf1tBGqXy5ZZnCrjdDlVtGyg+zQxCEiIiIiIiIiIiIiIiIi+lx/AOqWaLX4TpveAAAAAElFTkSuQmCC",
  jb_lock: "iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAACLUlEQVR42u3c0U7DMBBEUbzq//9yea0qaARqk/XOuW8gEWU91/HaDf36AgAAAAAAAAAAAAAA01hpBd/v9/vhoKy1CBAWeqoMS/DZIizBZ4tQwu91fQJsEM4kCUr42RKsxPBfrePvvBYBGoX/n6A+eW1LQPPw//J3Oy8Ha3L475yZU08Qx20DPxXG1IOgmjj7PxXW0XV3XApK+NkSjF0CMFCAq2f/xKfAmCfA2U3alKawpsx+96sHQKoAVz2OJywDWwiw61HrDvddZn/2U0APoAcAAUCAHRupLuvvO98wIgAIAAKAADiD226N34481tPt4Oi222B2PXl7vC/vA0APAAKAACAACAACoOu2utPNTDsAejnwXT7JFHq2DCX87CdfCT9bghJ+tgQl/GwJSvjZEqxuRa211g4vgv631qP6zq61jQBJX9HeaUxanAQmht+l7upgOq4btzILsuv3YVA4BCAACAACgAAgANK4pRb+0yFL4plECf/49wQICD9VgkoOfz2QKkElh//q5xQJInuA35o9TSCcA4AAtoEEmL/uP4d91CROJeok8PmN3N9mfFIzGLcEHIWbthOwDbQNhF0ACAACgAAgAAgAAoAAIAAIAAJgMLH/GJL+xRSeACAAGgiQ/gVSV9d/igDW277jVmZBdt23boOR8LToJPwy07O3qTWxKOE37gFI0Gt8KqFI4TfcBZCgx3hUYtHCv2gXYJdAfgAAAAAAAAAAAADAKXwDsS0wzaqTx+IAAAAASUVORK5CYII=",
  jb_file_text: "iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAABgUlEQVR42u3dYa6CMBCFUSDuf8v1v4mJxAIzvees4Pn4nJZQddsAAAAAgPXtVf6QMcZo98/b9717AIf3wH/RdgxXAKZXjSWg+7tnhSXBBAgPWgDhEQggPIKye4CK6+nZC9thT2AChE8CAYRHIIDwCAQQHoEAZu2mf9jwVYxAAOERCCA8AgGERyCA8AgEEB6BAMIjEEB4BAIIj+Dl0swx6+KNMcadTxFNgHACWHiaCAAB3L2RE4AIBCCCPtwGPhiBZwFYAhAAAkAACAABIAAEgAAQAAJAAAgAASAArtD+QEi1z9t3Oy1kAlgCEAACQAC4C+hnxU/rmAAIAAEgAASAABAAAkAACAABMJETQZM5EYQlAAEgAASAuwC7bhMAASAABIAAEAACQAAIAAEgAB7lRNBJfjYOSwACQAAIAHcBT3MiyARAAAgAASAABIAAEAACQAAIAAEgAL4o+zSw2rd/mQAIAAGwmMdP01jrPy7IzSecjrQX7OIXXAJEAAAAAABwpTdlzYDX6BP7rwAAAABJRU5ErkJggg=="
};


// Add a subtle black silhouette stroke around the white glyphs.
// The source assets are 8-bit RGBA PNGs; this keeps the original artwork intact.
function outlinedPng(base64) {
  const zlib = require("node:zlib");
  const input = Buffer.from(base64, "base64");
  const signature = input.subarray(0, 8);
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idats = [];
  for (let p = 8; p < input.length;) {
    const length = input.readUInt32BE(p);
    const type = input.toString("ascii", p + 4, p + 8);
    const data = input.subarray(p + 8, p + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === "IDAT") idats.push(data);
    p += 12 + length;
  }
  if (bitDepth !== 8 || colorType !== 6 || interlace !== 0) {
    throw new Error("Unsupported icon PNG format; expected non-interlaced RGBA PNG");
  }
  const raw = zlib.inflateSync(Buffer.concat(idats));
  const stride = width * 4;
  const pixels = Buffer.alloc(height * stride);
  const paeth = (a, b, c) => {
    const q = a + b - c, da = Math.abs(q - a), db = Math.abs(q - b), dc = Math.abs(q - c);
    return da <= db && da <= dc ? a : db <= dc ? b : c;
  };
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= 4 ? pixels[y * stride + x - 4] : 0;
      const b = y ? pixels[(y - 1) * stride + x] : 0;
      const c = y && x >= 4 ? pixels[(y - 1) * stride + x - 4] : 0;
      let predictor = 0;
      if (filter === 1) predictor = a;
      else if (filter === 2) predictor = b;
      else if (filter === 3) predictor = Math.floor((a + b) / 2);
      else if (filter === 4) predictor = paeth(a, b, c);
      else if (filter !== 0) throw new Error("Unsupported PNG filter");
      pixels[y * stride + x] = (v + predictor) & 255;
    }
  }
  const alpha = new Uint8Array(width * height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = pixels[i * 4 + 3];
  const output = Buffer.from(pixels);
  const radius = 2;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x;
    if (alpha[i] !== 0) continue;
    let edge = false;
    for (let dy = -radius; dy <= radius && !edge; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy > radius * radius) continue;
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && nx < width && ny >= 0 && ny < height && alpha[ny * width + nx] > 24) {
          edge = true; break;
        }
      }
    }
    if (edge) {
      const o = i * 4;
      output[o] = 0; output[o + 1] = 0; output[o + 2] = 0; output[o + 3] = 255;
    }
  }
  const crcTable = outlinedPng.crcTable || (outlinedPng.crcTable = Array.from({length:256}, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    return c >>> 0;
  }));
  const crc32 = buffer => {
    let c = 0xffffffff;
    for (const byte of buffer) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const name = Buffer.from(type);
    const out = Buffer.alloc(data.length + 12);
    out.writeUInt32BE(data.length, 0); name.copy(out, 4); data.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  const scanlines = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) output.copy(scanlines, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  return Buffer.concat([signature, chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(scanlines)), chunk("IEND", Buffer.alloc(0))]);
}

const emojiIds = new Map();

async function registerAppEmojis(client) {
  await client.application.fetch();
  const existing = await client.application.emojis.fetch();
  for (const [name, image] of Object.entries(ICONS)) {
    // Use a new emoji name so Discord does not keep serving the previous unoutlined image.
    const outlinedName = `${name}_outlined`;
    let emoji = existing.find(item => item.name === outlinedName);
    if (!emoji) {
      emoji = await client.application.emojis.create({
        attachment: outlinedPng(image),
        name: outlinedName
      });
    }
    emojiIds.set(name, emoji.id);
  }
  return emojiIds.size;
}

function icon(name) {
  const id = emojiIds.get(name);
  return id ? `<:${name}:${id}>` : "";
}

module.exports = { registerAppEmojis, icon };
