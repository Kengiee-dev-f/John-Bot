const { Buffer } = require("node:buffer");
const { PNG } = require("pngjs");

const ICONS = {
  jb_shield_check: "iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAADLUlEQVR42u2dwW7jMAxETSP//8vuqUAQBGlcmyKH8+ay2B7aiPNIKxIlbxtCCCGEEEIIIYQQQtN1HMfx/K+jHs7Gv/tZRIRTLMLZ9D+DYwBDYLw3CIHp3jAExnuDEJjuDUM4G/9snOtcIRyz/ZNRK/4GAIjM5B2qQjhnu+JnGQ9A96ybVhWCbPeuCkG2e48jyHbvsQVZ4j3eICO8q0Lb2fLEHbgrMZECoONAJ4CQEZsWALh14XSKVWlLmLPxrzGo2tV8YHovEFbDsBN6bwEAACAAWPicdz6EcfVbQcb8iQpABUAAgAAAAQACAAQACAAQACAAuCZWA89r9SogFWChgTwCTMxXgwAAEjJfCQIASCr7KhAAQOIzXwECAEie8HWHAACSZ/vdm2ABwNh8ADA3HwDMzU8HYMpy8ArzK5aBqQDGmQ8AmA8A7uYDgLn5AJA4yQWARlma8XunHHPflc2/GwI38yUByNp7dzRfDoCsvXdX85cAcNdqYNbeewfzq1YBZSpA1t473ckiAJzJggxYJl9sJTMHuBMCzG8EQJYZd0wYV5hf/RiS+xp4BQIy/804u2T72YCfNbOj+ZWz/6UAfBP8qrd6VWZ+VlzaPQK+GUSHt3u7mS85B8gKkusdxnsno6ru0V9tfpfsb1kBVkPQ0fyxXwOzg33293ct+ys/195xcCteOVNhfqfSP2YS+J8g8tKKYgCyq8Cnv1Flfsfs37bCV8c6NWF0HmvZI4Ay3CMe+5Ts4fMLAkAVqI/DrjB41SrQdeI3/msgEgNgYhVQyH65CqACARdFMiGUGe+uFpTu2aVS+pkEop4AKFcBteynAqCeAChWAcXs37ZteyjT+xv0ysCq71W0fQRkHAitNL9t+5lSpncK8pR+hlHHw1dVgknNLHKrb5XBn9jFNPZ0MDeIDV4HWA3B5P5F2YWgVRBMb14dsQNXefxcfRdzzBbsnZnq1LI+Zi/grkcCdwUbQ8BdwcYQuF4XO7oN6861gKkta6P7Abg+xhyAO8zjplBjCBw6le3O5jks7lABLpjrdj7Bsin01eTf/3NaGSGEEEIIIYQQQgghhBBCCI3SDymNZOq06biLAAAAAElFTkSuQmCC",
  jb_user_round: "iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAACVElEQVR42u3cy3LjMAxE0RA1///LzjaricsRJQJ97jpxkegmwJf49QUAAAAAAAAAAAAAGMhK6/Dr9Xr9GpS1FgOEiZ5qhkX4bCMU8Z/5PRmgifDTs0ERPzsbFPGzTbASxf9fCr/ytzrwL2a9+6ZQP/9u6sRvVAnYubHzzv91N0kRP9sEY/cBrqzPk3cDa+rov1q0336vaxYoIz87E4wuARhqgFPTbccyMC4D7E7T08qAEqAEgAHAAGAAMAAYoDm71+LTjohbGuDUtXjHPQIlQAmYx640PfGGUFsD3H08e/fxMwMcNGIn3w1sbYA7rmtN/5i0fQbYaYKEL4ljroX/FPPK7wLaDyD1PmvdP3YSeLcYUy6GjFoF3CXKpFtBY++77ygJbgUHZ4OpH4d4IyhU+CgDpK3tGUAGyDWAN4ICDfDk7l13MyyiZ5thET7bCIvw2UZYhM82wkoR/hMRTmhDpAH+GvidgT65bSMM8GmAnwhsp7Yeb4BPgnlSILu2f3UM3smTqm59WZ0C1ml93aVfJUjPL/0e3co+XfwJBy8n97UE5Jxs8EQmqO5Bm1gSRhsg+UbOiS+PF/GzTVDdgqMcNDXA1O/rd5ngrixQRkR2v+uE0Y/n4lZGQXb/y+jPzgJl9GdnAe8EhsMADKD+J88DHssA6v8Z8VAClAAkc/k7ger+/nnAleXi1oci1f334xN1GARzADAAGAAMAAYAA+Aubt0HsEkkA4ABwAA4hi1782r9JrE2nKVUl4YSf09Mq1uDAQAAAAAAAAAAAAAAAAAAAAAAAADf88FE0CY4Vs0AAAAASUVORK5CYII=",
  jb_clock: "iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAC5UlEQVR42u2dS5bcMAwDh7z/nTubbPMybesDEFUHyIgkBFJWx/75AQAAAAAAAAAAAAAAAACAgVRKoJ/P5/N1cqoKAQQUOlkYRdGzxVAUPVsMReGzhVAUPlsIReGzhVAphX9SBIU1RArgbeJ3Jlp5bSME8DTBNxLrtFZ5ATgn03nt5Vh85aHKLRar3eN0vnaJq0nS/aPf1UfZ6sWfcPGiHGuTEB03uOEETfGzRVBqxU/4EYZSHpria7rBKSeoxOL/bz2n1qKQl3bZEalOYN8CVHabqwh2t4K+WXy4n8e+uej03a8wFLZy0IjAdAag7/vMA03as2l2f7YLtFJwcD5PfXL3g16em92f7QLN7s92AU4BnAKw/+Q2sEQA2L9vG2h2f7YLMAMwA2D/yW1gqwNg//p5pAXQAgABAAIABLB0AmUAPDcIvjkJ4AA4ACAAQACAAAABwNupGgEMEkGCEBBAuBtECuDbh1ST3QAHCHeDWAHUX9Jng3gHeHpnMUUIry9sJl0IKb/1e1eemQHC3QABLJoNXIdEBBDuBggg3A14TZzBkVH6NXFJP/16Euvu/Lz992kBB9tC5Aww9Rn6b0SwQigWr4pNftnzv2I/kZMVf+NIC5h+pbqr2CfyxgywwQ2cHLHVdwFusPfvSH0yBs7nqx3Vj8usy3NPVDW7/6IAbn8CZXrxV7ssp4BwtggAF/DY/VcdABFo5GObAJS+jjmh+LtOWLwmLuzYd7wFMA/o9X25U0CqCBTilnldfJoIVD6sKfXJmBQRKH1VtRSDnzpAKsZ+fAb4bXDT3EBV+FeGwDQRKLteOSTGtSU4xHf1GPhN0G5u4CLuckuWuhu4xVKuiVMSg/Pay30H3Uymc+FlBbCi3+9MsPLaxghgx9D39H/33l5DrAAmPQtQHlptztaOQnB4djH64QqFHygAZSE4Pq0cceN2Uwzut5axV67JRR8tgJXC4EetAAAAAAAAAAAAAAAAAODLH5FNBOKrDst6AAAAAElFTkSuQmCC",
  jb_paperclip: "iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAACzUlEQVR42u3dXW7kIBBFYYOy/y33PI1GGilJJ8ZQP99dQFxwbhV2QZrrIiIiIiIiIiIiIiIiIqKaGqbgn16v1+vtiRtjMEAj4FUNMYBfPKHJjDCA722EAXxvIwzgexthgt8zntIV4M5kv5OpT/99BtgIfwWQE89kgJsgnoCQsZE0usHfMfGRYmnxEhhtwt99ToQXw9EB/slMix7fBP98NThZCSb4vU0wwe9tgpKdwKht14hxzWrZH37z5Zv4dleBsnsBpz85s2jK/p8//64JIlWBMhVgF/xVkKIsVbNK9p949pMx7RrvlP33QGTfGp6yP26/Yce4p+w/C/90FZiyP17m7xz/lP3n4dsNTFRtqvxLGAOAH98Au9b/CodK2lWAVUCiwD9lsNZLQNeyzwDg9zYA+AkM8BWkO3Aiw//quU+9CE6Z3zPz2xkA/MYGAL+xAcBvbADwGxsA/De/PMDv8wncogJUhv9EP2CC3zv+CX7v+Cf7v+Cf4veOf4PeO3y+ENI/fL4Q0j98vhDSPf4LfO/5yjSDwGxsAfBUAfAYAnwHAZwDwGQB8BgCfAcBnAPAZAHwGAJ8BwGcA8BkAfAYAnwHAv67ruj4iTWKV/fxMY1QBmmY+A4DPAN3hM0Bz+OEMEOVKtjvws10rt90A0bPmycy3G6jsqwDgM0C494BV8DNeKxvyEoQTmbYinoxdzpBLwIlM+gzQCviWgCQZ8X9Mq2J0IihRT+AvrJ9Ay3yl/IgOOnvfwJEw8g5wJ0Mil9fs2Z+mAkQ0QeZ1P5wBsjVZHAptbIJqLeNwgb4LefckR42r7VfAzmpQZb1PUQF+M+FPZV2UONoZ4LdZt/NC6QrwQxtgRfndsZGT/YxAiuCjrsEOhTae6Cqng9IN4nQ1qHYsLO1gdhuh6h2D6Qf1tBGqXy5ZZnCrjdDlVtGyg+zQxCEiIiIiIiIiIiIiIiIi+lx/AOqWaLX4TpveAAAAAElFTkSuQmCC",
  jb_lock: "iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAACLUlEQVR42u3c0U7DMBBEUbzq//9yea0qaARqk/XOuW8gEWU91/HaDf36AgAAAAAAAAAAAAAA01hpBd/v9/vhoKy1CBAWeqoMS/DZIizBZ4tQwu91fQJsEM4kCUr42RKsxPBfrePvvBYBGoX/n6A+eW1LQPPw//J3Oy8Ha3L475yZU08Qx20DPxXG1IOgmjj7PxXW0XV3XApK+NkSjF0CMFCAq2f/xKfAmCfA2U3alKawpsx+96sHQKoAVz2OJywDWwiw61HrDvddZn/2U0APoAcAAUCAHRupLuvvO98wIgAIAAKAADiD226N34481tPt4Oi222B2PXl7vC/vA0APAAKAACAACAACoOu2utPNTDsAejnwXT7JFHq2DCX87CdfCT9bghJ+tgQl/GwJSvjZEqxuRa211g4vgv631qP6zq61jQBJX9HeaUxanAQmht+l7upgOq4btzILsuv3YVA4BCAACAACgAAgANK4pRb+0yFL4plECf/49wQICD9VgkoOfz2QKkElh//q5xQJInuA35o9TSCcA4AAtoEEmL/uP4d91CROJeok8PmN3N9mfFIzGLcEHIWbthOwDbQNhF0ACAACgAAgAAgAAoAAIAAIAAJgMLH/GJL+xRSeACAAGgiQ/gVSV9d/igDW277jVmZBdt23boOR8LToJPwy07O3qTWxKOE37gFI0Gt8KqFI4TfcBZCgx3hUYtHCv2gXYJdAfgAAAAAAAAAAAADAKXwDsS0wzaqTx+IAAAAASUVORK5CYII=",
  jb_file_text: "iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAABgUlEQVR42u3dYa6CMBCFUSDuf8v1v4mJxAIzvees4Pn4nJZQddsAAAAAgPXtVf6QMcZo98/b9717AIf3wH/RdgxXAKZXjSWg+7tnhSXBBAgPWgDhEQggPIKye4CK6+nZC9thT2AChE8CAYRHIIDwCAQQHoEAZu2mf9jwVYxAAOERCCA8AgGERyCA8AgEEB6BAMIjEEB4BAIIj+Dl0swx6+KNMcadTxFNgHACWHiaCAAB3L2RE4AIBCCCPtwGPhiBZwFYAhAAAkAACAABIAAEgAAQAAJAAAgAASAArtD+QEi1z9t3Oy1kAlgCEAACQAC4C+hnxU/rmAAIAAEgAASAABAAAkAACAABMJETQZM5EYQlAAEgAASAuwC7bhMAASAABIAAEAACQAAIAAEgAB7lRNBJfjYOSwACQAAIAHcBT3MiyARAAAgAASAABIAAEAACQAAIAAEgAL4o+zSw2rd/mQAIAAGwmMdP01jrPy7IzSecjrQX7OIXXAJEAAAAAABwpTdlzYDX6BP7rwAAAABJRU5ErkJggg=="
};



function decodePngPayload(base64) {
  const input = Buffer.from(base64, "base64");
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (input.length < 20 || !input.subarray(0, 8).equals(signature)) {
    throw new Error("Invalid PNG signature");
  }

  // Some embedded assets contain harmless trailing bytes after IEND.
  // PNG.sync.read is strict about those bytes, so pass only the complete PNG.
  let offset = 8;
  while (offset + 12 <= input.length) {
    const length = input.readUInt32BE(offset);
    const chunkEnd = offset + 12 + length;
    if (chunkEnd > input.length) throw new Error("Truncated PNG chunk");
    const type = input.toString("ascii", offset + 4, offset + 8);
    if (type === "IEND") return PNG.sync.read(input.subarray(0, chunkEnd));
    offset = chunkEnd;
  }
  throw new Error("PNG is missing its IEND chunk");
}

function outlinedPng(base64, radius = 2) {
  const source = decodePngPayload(base64);
  const { width, height, data } = source;
  const output = new PNG({ width, height });
  const mask = new Uint8Array(width * height);

  for (let i = 0; i < width * height; i++) {
    mask[i] = data[i * 4 + 3] > 0 ? 1 : 0;
  }

  // Draw a black silhouette halo behind the original artwork.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = (y * width + x) * 4;
      const sourceAlpha = data[index + 3];
      if (sourceAlpha) {
        output.data[index] = data[index];
        output.data[index + 1] = data[index + 1];
        output.data[index + 2] = data[index + 2];
        output.data[index + 3] = sourceAlpha;
        continue;
      }

      let nearArtwork = false;
      for (let dy = -radius; dy <= radius && !nearArtwork; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy > radius * radius) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < width && ny >= 0 && ny < height && mask[ny * width + nx]) {
            nearArtwork = true;
            break;
          }
        }
      }

      if (nearArtwork) {
        output.data[index] = 0;
        output.data[index + 1] = 0;
        output.data[index + 2] = 0;
        output.data[index + 3] = 255;
      }
    }
  }

  return PNG.sync.write(output);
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
  return id ? `<:${name}_outlined:${id}>` : "";
}

module.exports = { registerAppEmojis, icon, outlinedPng, decodePngPayload };
