const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { describe, it, beforeEach, afterEach } = require("node:test");

describe("directories", () => {
  let tempDir;
  let testDir1;
  let testDir2;
  let originalEnv;
  let originalDirFile;
  let directories;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "st-test-"));
    testDir1 = path.join(tempDir, "dir1");
    testDir2 = path.join(tempDir, "dir2");
    fs.mkdirSync(testDir1);
    fs.mkdirSync(testDir2);

    originalEnv = process.env.HOME;
    originalDirFile = process.env.ST_DIRECTORIES_FILE;
    process.env.HOME = tempDir;
    process.env.ST_DIRECTORIES_FILE = path.join(tempDir, "directories.json");

    // Clear module cache to pick up new env vars
    delete require.cache[require.resolve("../src/directories")];
    directories = require("../src/directories");
  });

  afterEach(() => {
    process.env.HOME = originalEnv;
    if (originalDirFile) {
      process.env.ST_DIRECTORIES_FILE = originalDirFile;
    } else {
      delete process.env.ST_DIRECTORIES_FILE;
    }
    fs.rmSync(tempDir, { recursive: true, force: true });

    // Clear module cache
    delete require.cache[require.resolve("../src/directories")];
  });

  describe("normalizeDirectory", () => {
    it("should normalize valid directory entry", () => {
      const entry = {
        path: "/home/user/projects",
        createdAt: "2026-04-03T10:00:00.000Z",
        lastUsedAt: "2026-04-03T12:00:00.000Z",
        useCount: 5,
      };

      const result = directories.normalizeDirectory(entry);

      assert.strictEqual(result.path, "/home/user/projects");
      assert.strictEqual(result.createdAt, "2026-04-03T10:00:00.000Z");
      assert.strictEqual(result.lastUsedAt, "2026-04-03T12:00:00.000Z");
      assert.strictEqual(result.useCount, 5);
    });

    it("should return null for empty path", () => {
      const result = directories.normalizeDirectory({ path: "" });
      assert.strictEqual(result, null);
    });

    it("should set default values for missing fields", () => {
      const result = directories.normalizeDirectory({ path: "/test" });
      assert.strictEqual(result.path, "/test");
      assert.ok(result.createdAt);
      assert.strictEqual(result.lastUsedAt, null);
      assert.strictEqual(result.useCount, 0);
    });
  });

  describe("addDirectory", () => {
    it("should add new directory", () => {
      const result = directories.addDirectory(testDir1);

      assert.strictEqual(result.added, true);
      assert.strictEqual(result.directory.path, testDir1);
      assert.strictEqual(result.directory.useCount, 0);
    });

    it("should reject duplicate directory", () => {
      directories.addDirectory(testDir1);
      const result = directories.addDirectory(testDir1);

      assert.strictEqual(result.added, false);
      assert.strictEqual(result.directory.path, testDir1);
    });

    it("should handle 'current' keyword", () => {
      const originalCwd = process.cwd();
      process.chdir(testDir1);

      const result = directories.addDirectory("current");

      assert.strictEqual(result.added, true);
      assert.strictEqual(fs.realpathSync(result.directory.path), fs.realpathSync(testDir1));

      process.chdir(originalCwd);
    });

    it("should throw error for non-existent directory", () => {
      assert.throws(() => {
        directories.addDirectory("/non/existent/path");
      }, /Directory does not exist/);
    });

    it("should throw error for file path", () => {
      const filePath = path.join(tempDir, "file.txt");
      fs.writeFileSync(filePath, "test");

      assert.throws(() => {
        directories.addDirectory(filePath);
      }, /Not a directory/);
    });
  });

  describe("listDirectories", () => {
    it("should return empty array for new store", () => {
      const result = directories.listDirectories();
      assert.deepStrictEqual(result, []);
    });

    it("should return sorted directories", () => {
      directories.addDirectory(testDir1);
      // Small delay to ensure different timestamps
      const now = Date.now();
      while (Date.now() === now) {
        // Wait for next millisecond
      }
      directories.addDirectory(testDir2);

      const result = directories.listDirectories();

      assert.strictEqual(result.length, 2);
      // Most recently added (testDir2) should be first
      assert.strictEqual(result[0].path, testDir2);
      assert.strictEqual(result[1].path, testDir1);
    });

    it("should sort by lastUsedAt", () => {
      directories.addDirectory(testDir1);
      directories.addDirectory(testDir2);
      directories.markDirectoryUsed(testDir1);

      const result = directories.listDirectories();

      assert.strictEqual(result[0].path, testDir1);
      assert.strictEqual(result[1].path, testDir2);
    });
  });

  describe("deleteDirectory", () => {
    it("should delete existing directory", () => {
      directories.addDirectory(testDir1);
      const result = directories.deleteDirectory(testDir1);

      assert.strictEqual(result, true);
      assert.strictEqual(directories.listDirectories().length, 0);
    });

    it("should return false for non-existent directory", () => {
      const result = directories.deleteDirectory("/non/existent");
      assert.strictEqual(result, false);
    });
  });

  describe("markDirectoryUsed", () => {
    it("should update lastUsedAt and useCount", () => {
      directories.addDirectory(testDir1);
      directories.markDirectoryUsed(testDir1);

      const dirList = directories.listDirectories();
      assert.strictEqual(dirList[0].useCount, 1);
      assert.ok(dirList[0].lastUsedAt);
    });

    it("should increment useCount on multiple uses", () => {
      directories.addDirectory(testDir1);
      directories.markDirectoryUsed(testDir1);
      directories.markDirectoryUsed(testDir1);

      const dirList = directories.listDirectories();
      assert.strictEqual(dirList[0].useCount, 2);
    });

    it("should return false for non-existent directory", () => {
      const result = directories.markDirectoryUsed("/non/existent");
      assert.strictEqual(result, false);
    });
  });
});
