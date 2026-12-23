// A small zip writer. Pictures are already compressed, so files are stored as they are.

const table = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function zip(files: { name: string; bytes: Uint8Array<ArrayBuffer> }[]): Blob {
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const day = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const body: Uint8Array<ArrayBuffer>[] = [];
  const directory: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;

  for (const { name, bytes } of files) {
    const path = new TextEncoder().encode(name);
    const header = (central: boolean) => {
      const view = new DataView(new ArrayBuffer(central ? 46 : 30));
      let at = 0;
      const u16 = (value: number) => (view.setUint16(at, value, true), (at += 2));
      const u32 = (value: number) => (view.setUint32(at, value, true), (at += 4));
      u32(central ? 0x02014b50 : 0x04034b50);
      if (central) u16(20);
      u16(20);
      u16(0x0800); // Names are UTF-8
      u16(0); // Stored, not compressed
      u16(time);
      u16(day);
      u32(crc32(bytes));
      u32(bytes.length);
      u32(bytes.length);
      u16(path.length);
      u16(0);
      if (central) {
        u16(0);
        u16(0);
        u16(0);
        u32(0);
        u32(offset);
      }
      return new Uint8Array(view.buffer);
    };
    directory.push(header(true), path);
    const local = header(false);
    body.push(local, path, bytes);
    offset += local.length + path.length + bytes.length;
  }

  const size = directory.reduce((total, part) => total + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...body, ...directory, new Uint8Array(end.buffer)], { type: 'application/zip' });
}
