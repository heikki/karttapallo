import { Database } from 'bun:sqlite';
import { describe, expect, test } from 'bun:test';

import { discoverKeywordJoin, queryAssets } from './db';

/**
 * A keyword join table as Core Data names it: the digits are entity numbers,
 * and they are what moves between schema versions.
 */
function libraryWithKeywords(assetEntity: number, keywordEntity: number) {
  const db = new Database(':memory:');
  db.run(
    `CREATE TABLE Z_${assetEntity}KEYWORDS (
       Z_${assetEntity}ASSETATTRIBUTES INTEGER,
       Z_${keywordEntity}KEYWORDS INTEGER)`
  );
  return db;
}

describe('discoverKeywordJoin', () => {
  // macOS 27 renumbered keywords from 52 to 53, and the hardcoded column name
  // turned every info panel into a 500.
  test('finds the columns whatever entity numbers the schema uses', () => {
    for (const keywordEntity of [52, 53, 999]) {
      const db = libraryWithKeywords(1, keywordEntity);

      expect(discoverKeywordJoin(db)).toEqual({
        tableName: 'Z_1KEYWORDS',
        keywordColumn: `Z_${keywordEntity}KEYWORDS`,
        attributesColumn: 'Z_1ASSETATTRIBUTES'
      });
      db.close();
    }
  });

  test('follows the table name renumbering too', () => {
    const db = libraryWithKeywords(4, 53);

    expect(discoverKeywordJoin(db)?.tableName).toBe('Z_4KEYWORDS');
  });

  // Keywords are then a row the panel doesn't show, not a failed read.
  test('yields null when the library has no keyword join table', () => {
    const db = new Database(':memory:');
    db.run('CREATE TABLE ZASSET (Z_PK INTEGER)');

    expect(discoverKeywordJoin(db)).toBeNull();
  });
});

/** The tables `queryAssets` reads, with only the columns it selects. */
function libraryWithAssets() {
  const db = new Database(':memory:');
  db.run(`CREATE TABLE ZASSET (
    Z_PK INTEGER, ZUUID TEXT, ZKIND INTEGER, ZDATECREATED REAL,
    ZLATITUDE REAL, ZLONGITUDE REAL, ZDURATION REAL, ZHIDDEN INTEGER,
    ZTRASHEDSTATE INTEGER, ZADJUSTMENTSSTATE INTEGER, ZDIRECTORY TEXT,
    ZFILENAME TEXT)`);
  db.run(`CREATE TABLE ZADDITIONALASSETATTRIBUTES (
    ZASSET INTEGER, ZORIGINALFILENAME TEXT, ZTIMEZONEOFFSET INTEGER,
    ZTIMEZONENAME TEXT, ZGPSHORIZONTALACCURACY REAL)`);
  db.run(
    'CREATE TABLE ZEXTENDEDATTRIBUTES (ZASSET INTEGER, ZCAMERAMAKE TEXT, ZCAMERAMODEL TEXT)'
  );
  db.run(
    'CREATE TABLE ZGENERICALBUM (Z_PK INTEGER, ZKIND INTEGER, ZTITLE TEXT, ZUUID TEXT)'
  );
  db.run('CREATE TABLE Z_33ASSETS (Z_30ALBUMS INTEGER, Z_3ASSETS INTEGER)');
  return db;
}

function addAsset(
  db: Database,
  pk: number,
  kind: number,
  flags: { hidden?: number; trashed?: number } = {}
) {
  db.run(
    'INSERT INTO ZASSET VALUES (?, ?, ?, 0, 60, 25, 0, ?, ?, 0, NULL, NULL)',
    [pk, `U${pk}`, kind, flags.hidden ?? 0, flags.trashed ?? 0]
  );
}

describe('queryAssets', () => {
  test('returns visible photos and videos with their user albums', () => {
    const db = libraryWithAssets();
    addAsset(db, 1, 0);
    addAsset(db, 2, 1);
    addAsset(db, 3, 0, { hidden: 1 });
    addAsset(db, 4, 0, { trashed: 1 });
    db.run(`INSERT INTO ZGENERICALBUM VALUES
      (10, 2, 'Tampere', 'A10'), (11, 2, 'Lappi', 'A11'),
      (12, 1507, 'Smart', 'A12')`);
    db.run(`INSERT INTO Z_33ASSETS VALUES (10, 1), (11, 1), (12, 1), (11, 2)`);

    const records = queryAssets(db);

    expect(records.map((r) => [r.uuid, r.type, [...r.albums].sort()])).toEqual([
      ['U1', 'photo', ['Lappi', 'Tampere']],
      ['U2', 'video', ['Lappi']]
    ]);
    db.close();
  });
});
