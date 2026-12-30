// Compile-time checks only. Keep the producer and consumer on the same
// browser save contract, including the distinction between unread and absent.
import type { projectFiles } from '../js/project-files.js';
import type { projectPersistence, KnownRevision, Snapshot, Status } from '../js/project-persistence.js';

type Assert<T extends true> = T;
type Coordinator = ReturnType<typeof projectPersistence.create>;
type StorageRecord = ReturnType<typeof projectFiles.storageRecord>;
type ReadRequest = Parameters<Parameters<Coordinator['read']>[0]>[0];
type ReadRevision = Extract<ReadRequest, {ok: true}>['revision'];

type UnreadCannotWrite = Assert<symbol extends KnownRevision ? false : true>;
type AbsentCanWrite = Assert<undefined extends KnownRevision ? true : false>;
type ReadCanWrite = Assert<ReadRevision extends KnownRevision ? true : false>;
type FileFitsSnapshot = Assert<StorageRecord extends Snapshot['project'] ? true : false>;
type ConflictRequiresFailure = Assert<{ok: true, reason: 'conflict'} extends Status ? false : true>;
type NoUnknownPayload = Assert<unknown extends Snapshot['project'] ? false : true>;
