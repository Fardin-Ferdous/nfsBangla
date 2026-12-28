"""Just enough of a .blend reader (uncompressed, 64-bit, little-endian) to get meshes out without Blender.
It only reads data: nothing stored in the file is ever run."""
import re
import struct

SIZES = {'char': 1, 'uchar': 1, 'short': 2, 'ushort': 2, 'int': 4, 'long': 4, 'ulong': 4, 'float': 4, 'double': 8, 'int64_t': 8, 'uint64_t': 8, 'int8_t': 1}
CODES = {'char': 'b', 'uchar': 'B', 'short': 'h', 'ushort': 'H', 'int': 'i', 'float': 'f', 'double': 'd', 'int64_t': 'q', 'uint64_t': 'Q', 'int8_t': 'b'}


class Blend:
    def __init__(self, path):
        self.d = d = open(path, 'rb').read()
        assert d[:9] == b'BLENDER-v', 'compressed or 32-bit file'
        self.blocks, self.by_ptr = [], {}
        o = 12
        while o < len(d):
            code, size, ptr, sdna, n = struct.unpack_from('<4siQii', d, o)
            o += 24
            code = code.rstrip(b'\0').decode()
            if code == 'ENDB':
                break
            if code == 'DNA1':
                self._dna(o)
            b = (code, o, size, ptr, sdna, n)
            self.blocks.append(b)
            self.by_ptr[ptr] = b
            o += size

    def _dna(self, o):
        d = self.d
        p = o + 8
        n, = struct.unpack_from('<i', d, p); p += 4

        def strings(p, n):
            out = []
            for _ in range(n):
                e = d.index(b'\0', p)
                out.append(d[p:e].decode()); p = e + 1
            return out, p
        names, p = strings(p, n)
        align = lambda p: o + ((p - o + 3) & ~3)
        p = align(p) + 4
        n, = struct.unpack_from('<i', d, p)
        types, p = strings(p + 4, n)
        p = align(p) + 4
        sizes = struct.unpack_from(f'<{n}h', d, p)
        p = align(p + 2 * n) + 4
        n, = struct.unpack_from('<i', d, p); p += 4
        self.structs, self.index = [], {}
        for _ in range(n):
            t, k = struct.unpack_from('<hh', d, p); p += 4
            fields, off = {}, 0
            for _ in range(k):
                ft, fn = struct.unpack_from('<hh', d, p); p += 4
                name = names[fn]
                count = 1
                for a in re.findall(r'\[(\d+)\]', name):
                    count *= int(a)
                ptr = name.startswith('*') or name.startswith('(')
                size = 8 if ptr else sizes[ft]
                fields[re.sub(r'[*()]|\[\d+\]', '', name)] = (types[ft], ptr, count, off)
                off += size * count
            self.structs.append((types[t], sizes[t], fields))
            self.index[types[t]] = len(self.structs) - 1

    def at(self, ptr):
        """All records of the block a pointer leads to."""
        b = self.by_ptr.get(ptr)
        return [Rec(self, b[4], b[1] + i * self.structs[b[4]][1]) for i in range(b[5])] if b else []

    def all(self, code):
        return [Rec(self, b[4], b[1], b[3]) for b in self.blocks if b[0] == code]

    def raw(self, ptr):
        b = self.by_ptr.get(ptr)
        return self.d[b[1]:b[1] + b[2]] if b else b''

    def chain(self, listbase):
        out, p = [], listbase.first
        while p:
            r = self.at(p)
            if not r:
                break
            out.append(r[0]); p = (r[0] if r[0].has('next') else r[0].modifier).next
        return out


class Rec:
    def __init__(self, f, s, o, ptr=0):
        self.__dict__.update(f=f, s=s, o=o, ptr=ptr)

    @property
    def type(self):
        return self.f.structs[self.s][0]

    def has(self, k):
        return k in self.f.structs[self.s][2]

    def __getattr__(self, k):
        t, ptr, n, off = self.f.structs[self.s][2][k]
        o = self.o + off
        if ptr:
            v = struct.unpack_from(f'<{n}Q', self.f.d, o)
        elif t == 'char' and n > 1:
            return self.f.d[o:o + n].split(b'\0')[0].decode('utf8', 'replace')
        elif t in CODES:
            v = struct.unpack_from(f'<{n}{CODES[t]}', self.f.d, o)
        else:
            i = self.f.index[t]
            v = [Rec(self.f, i, o + j * self.f.structs[i][1]) for j in range(n)]
        return v[0] if n == 1 else v
