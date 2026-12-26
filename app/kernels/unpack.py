"""Take the data out of a zip, and out of zips inside it: unpack.py ARCHIVE FOLDER EXTENSIONS SKIP
EXTENSIONS and SKIP (file names) are separated by commas. Prints one line of JSON: the files written, and how many of each other kind were left."""
import collections, json, os, re, shutil, sys, tempfile, zipfile, zlib

archive, folder, wanted, skip = sys.argv[1], sys.argv[2], set(sys.argv[3].split(",")), set(sys.argv[4].split(","))
found, left, problems = [], collections.Counter(), []  # found: (zip it is in, entry, path as folders)


def look(z, inside, tmp, depth=0):
    for e in z.infolist():
        parts = [p for p in re.split(r"[/\\]", e.filename) if p not in ("", ".", "..")]
        if e.is_dir() or not parts or "__MACOSX" in parts or parts[-1].startswith(".") or parts[-1] in skip:
            continue
        ext = os.path.splitext(parts[-1])[1].lower().lstrip(".")
        if ext != "zip" and ext not in wanted:
            left[ext] += 1
        elif e.flag_bits & 1:
            problems.append(f"{parts[-1]} needs a password")
        elif ext != "zip":
            found.append((z, e, inside + parts))
        elif depth < 4:
            try:
                room(tmp, e.file_size)
                copy = tempfile.TemporaryFile(dir=tmp)
                with z.open(e) as src:
                    shutil.copyfileobj(src, copy, 1 << 20)
                look(zipfile.ZipFile(copy), inside + parts[:-1] + [parts[-1][:-4]], tmp, depth + 1)
            except (zipfile.BadZipFile, NotImplementedError):
                problems.append(f"{parts[-1]} couldn't be opened")


def room(where, size):
    if size > shutil.disk_usage(where).free * 0.9:
        raise OSError("there isn't enough space on the disk")


def here(path, e):
    """Whether this very file is there already, as when the same zip is added twice."""
    if os.path.islink(path) or not os.path.isfile(path) or os.path.getsize(path) != e.file_size:
        return False
    crc = 0
    with open(path, "rb") as f:
        while part := f.read(1 << 20):
            crc = zlib.crc32(part, crc)
    return crc == e.CRC


def clean(name):
    return re.sub(r'[<>:"|?*\x00-\x1f]', "-", name)


def unpack(tmp):
    with zipfile.ZipFile(archive) as z:
        look(z, [], tmp)
        os.makedirs(folder, exist_ok=True)
        room(folder, sum(e.file_size for _, e, _ in found))
        # 2023/survey.csv and 2024/survey.csv keep their folders in their names, so nobody has to guess which is which.
        same = collections.Counter(parts[-1].lower() for _, _, parts in found)
        files = []
        for source, e, parts in found:
            base, ext = os.path.splitext(clean("-".join(parts) if same[parts[-1].lower()] > 1 else parts[-1]))
            name, i = base + ext, 2
            while os.path.lexists(path := os.path.join(folder, name)) and not here(path, e):
                name, i = f"{base}-{i}{ext}", i + 1
            if os.path.exists(path):
                files.append(name)
                continue
            try:
                with source.open(e) as src, open(path, "xb") as out:
                    shutil.copyfileobj(src, out, 1 << 20)
                files.append(name)
            except (zipfile.BadZipFile, NotImplementedError, EOFError):
                os.remove(path)  # half a table would look like a whole one
                problems.append(f"{parts[-1]} is damaged")
        return files


try:
    with tempfile.TemporaryDirectory() as tmp:
        files = unpack(tmp)
        for z, _, _ in found:
            z.close()
    print(json.dumps({"files": files, "left": left, "problems": problems}))
except zipfile.BadZipFile:
    print(json.dumps({"error": "it isn't a zip file, or it is damaged"}))
except OSError as err:
    print(json.dumps({"error": err.strerror or str(err)}))
