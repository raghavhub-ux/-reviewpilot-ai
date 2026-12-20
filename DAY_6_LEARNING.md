# Day 6 · How ReviewPilot finds evidence across files

Imagine reviewing `receipt.ts`. You see `formatCents(totalDollars)`. The call looks legal because the input is a number. A second file, `money.ts`, shows that the helper divides its input by 100. Now there is evidence for a possible units bug. The reviewer can explain the mismatch and show you the exact definition to check.

## The ideas behind the feature

**Retrieval-augmented generation (RAG)** means searching for evidence before asking a model to answer. An ordinary review has the submitted code. A contextual review adds selected excerpts. The model's weights stay the same. New repository code becomes searchable through a refresh.

An **embedding** is an ordered list of numbers representing an input. Gemini maps a function and a question about similar behavior into the same mathematical space. For example, a query about formatting currency may find formatCents even when the word currency never appears in its definition. This is **semantic search**. It can miss exact identifiers, so the app also rewards matching file names and declarations when ranking candidates.

A **vector database** stores these lists and can find nearby lists efficiently. Pinecone runs that search. Supabase holds the actual source, ownership, job state and review records. This split lets the server check where the text came from before including it.

**Cosine similarity** measures alignment. For vectors a and b, the score is their dot product divided by the product of their lengths. For example, [1, 0] and [2, 0] score 1. [1, 0] and [0, 1] score 0. A zero vector has no direction and is rejected. The configured 0.55 cutoff is a starting point. A score of 0.8 does not mean an 80% probability that the code is relevant.

**Chunking** breaks files into useful pieces. A small function can fit in one piece. A large class may become several. Splitting near declarations helps preserve meaning. A line and byte cap handles unfamiliar syntax. A few overlapping lines help when a function crosses a hard boundary. Each piece remembers the original path, line numbers and content hash.

A **namespace** separates groups of vectors inside an index. ReviewPilot derives one for each account, repository and indexing attempt. **Metadata filters** further require matching tenant, repository, generation, commit and embedding version. Knowing a namespace alone should never grant access. A server GitHub check and database ownership checks happen before retrieval.

A **context window** is the finite amount of information the model can process at once. More input can also cost more and introduce distracting code. ReviewPilot adds at most five excerpts by default and caps their combined serialized size at 12,000 bytes. Bytes and tokens measure different things. This limit applies to the added array, while the review engine separately limits its input and output.

## Architecture

```mermaid
flowchart TD
  User[Signed-in user] -->|Confirm indexing| API[Next.js API]
  API -->|Persist job| PG[(Supabase)]
  PG -->|Claim lease| Worker[Worker]
  Worker -->|Read pinned tree and blobs| GH[GitHub App]
  Worker -->|Filtered source chunks| Emb[Gemini embeddings]
  Emb -->|Document vectors| PC[(Pinecone)]
  Worker -->|Save chunks and checkpoints| PG
  User -->|File opt-in| Review[Review service]
  PR[Day 5 PR worker] -->|Repository opt-in| Review
  Review -->|Check identity and revision| GH
  Review -->|Query text| Emb
  Review -->|Search with query vector| PC
  PC -->|IDs and similarity scores| Review
  PG -->|Owned source and line ranges| Review
  Review -->|Code and selected excerpts| AI[Gemini review]
  AI -->|Structured findings and source IDs| Validate[Validate report and citations]
  Validate -->|Review and references| PG
  PG -->|Owner only| UI[Report and source previews]
```

## Follow one request and its response

1. You install the GitHub App for a personal repository. Connecting it alone starts no indexing. Confirming **Index repository** sends a same-origin request with the repository ID. The server finds your account, checks the installation and saves a queued job before responding with HTTP 202.
2. A worker claims that job for a short period called a lease. It records the current default commit and a list of eligible files at that commit. Each successful step saves its position. A different invocation can continue after an interruption.
3. For each file the worker checks ignore rules, size, path and content. Supported code is split using language-independent declaration patterns. Document inputs include the path as a title. Gemini returns one vector per chunk. The worker validates counts and dimensions, writes vectors with metadata to Pinecone, and saves source and hashes in Supabase.
4. **Incremental indexing** reuses a stored file when its path, Git blob ID and embedding version match. It copies its existing vectors to the new namespace. Modified and renamed files get new document inputs. Deleted paths never enter the new list. This saves embedding calls but still uses vector reads and writes.
5. The worker checks the new record count. A database transaction makes the complete generation ready, retires the old one and schedules its cleanup. If the build fails, the previous generation stays intact. Reviews still require a matching commit.
6. For an opted-in review the server loads the repository using your authenticated account. It verifies GitHub access and the expected revision. File reviews use the current default head. PR reviews use the PR base, keeping proposed changes separate from existing definitions.
7. The embedding query uses the filename and code or a sample of changed paths and additions. Pinecone returns candidate IDs. The server checks their metadata and looks up the trusted text by job and path. It rejects weak matches, duplicates, overlapping excerpts and the target files, then applies the budget.
8. Gemini gets the original review input and an array of untrusted excerpts numbered S1, S2 and so on. Cross-file findings must list relevant IDs. Local findings use an empty list. The server checks IDs against this request, connects titles to sources and removes the extra field before normal review validation.
9. The existing review is saved first. A separate record holds context status, pinned locations and short previews. The browser loads these using the signed-in session. An empty search, timeout or access failure leaves a conventional review with an explanation when context was requested. A malformed model response fails validation.
10. You can expand an excerpt, compare it with the exact GitHub revision and decide whether the reasoning is sound. The UI distinguishes supplied context from sources cited by a specific finding.

## What the evidence can and cannot establish

Grounding a recommendation in a real definition can reduce hallucinations. A valid citation proves the source was retrieved. It cannot prove the model interpreted it correctly. Similarity can favor a misleading example or miss an imported dependency. The system has no full dependency graph, compiler or runtime execution. Filters may skip useful files and cannot guarantee perfect secret detection. Treat comments as potentially malicious, use approved test code and verify suggestions with tests.

## Internship interview practice

1. **Why add retrieval to a code reviewer?** A call site may hide a contract defined elsewhere. Retrieval supplies selected definitions so the reviewer can check assumptions.
2. **Why use two Gemini models?** The embedding model produces vectors for search. The generation model turns the submitted code and retrieved text into structured findings.
3. **Why choose 768 dimensions?** It is a recommended size for this model and keeps storage and transfer smaller than a 3,072-value vector. Compare relevance on representative examples before changing it.
4. **What happens if vector sizes differ?** The server rejects the index configuration or embedding response. Mixing dimensions makes the comparison invalid.
5. **Why store a model version?** Equal dimensions do not guarantee compatible vectors. Changing the embedding model, dimensions, formatting version or overlap invalidates reuse.
6. **Why use a document title and a query instruction?** The path helps describe a document. The query instruction tells the embedding model the search is for code.
7. **Why avoid one embedding per repository?** Unrelated topics blur together and a single vector gives no precise source range.
8. **How do you prevent duplicate vectors on retries?** The same version, path, range and content produce a stable ID. Repeating an upsert in the same namespace replaces the same record.
9. **What prevents two active builds?** A partial unique index covers queued and indexing jobs for one account and repository. A competing start gets HTTP 409.
10. **Why use a lease?** It gives one worker temporary responsibility. An expired claim can be recovered, and an old lease cannot publish a checkpoint.
11. **What if the server stops after writing vectors?** The file cursor has not advanced. The next worker repeats the safe upsert and commits the file with its checkpoint.
12. **Why build a second namespace?** Readers can use a complete previous snapshot during refresh. The database switches the ready generation only after verification.
13. **How are deleted files handled?** The replacement manifest omits them. A cleanup worker deletes records in the old namespace after retirement.
14. **What does a metadata filter add?** It constrains results to the expected tenant, repository, job, commit and model. The server also checks returned tags.
15. **How do you prevent cross-account reads?** Derive the user from the session, scope database lookups, verify GitHub ownership and use RLS for saved evidence. The service role stays private.
16. **Why query more than five candidates?** Some hits may be in the file under review, duplicate each other or fail the relevance threshold. Extra candidates allow useful replacements.
17. **How do you reduce prompt injection risk?** Delimit source as JSON data, keep instructions separate, attach no execution tools and validate output. These measures reduce risk without guaranteeing model behavior.
18. **Why use S1 instead of a model-generated URL?** The server can reject unknown IDs and build the actual link from a trusted commit, file and range.
19. **Why require an exact PR base commit?** A definition from a different branch revision could produce a misleading breaking-change warning.
20. **What happens if Pinecone is unavailable?** Optional retrieval times out or returns unavailable. The standard review can proceed if Gemini and storage still work.
21. **How are quotas protected?** Candidate file and byte limits, bounded retries, batch sizes and persisted call and embedding counters bound one job. Distributed limits would be needed for many server instances.
22. **How would you evaluate retrieval quality?** Build an approved set of call sites and expected definitions. Measure how often the correct definition appears in the first five results, irrelevant excerpts, latency and cost. Compare review accuracy with context on and off.
23. **Which tests need a live provider?** Mocked SDK calls check request shapes and error paths. Real account permissions, quotas, consistency latency and semantic quality still need a separate authorized exercise.
24. **Does deleting an index erase old reviews?** No. The index and its chunks are retired independently. A saved preview belongs to the parent review and is removed when that review is deleted.
