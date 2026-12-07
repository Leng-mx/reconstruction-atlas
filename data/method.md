# arXiv weekly term data

The atlas counts **papers per UTC week** in a defined subset of arXiv. Sixteen series track vocabulary in titles and abstracts. Three further series combine text matching with reviewed experiments to track agentic inverse graphics, real-to-sim reconstruction and simulation models. A paper may contribute to any combination of these series.

## Corpus and dates

- Start with arXiv papers primarily or secondarily classified as `cs.CV`, `cs.GR`, `cs.RO`, or `eess.IV`.
- Keep papers with a reconstruction context in the title or abstract. The rule covers photogrammetry, structure from motion, multi-view stereo, SLAM, visual odometry, depth estimation, novel-view synthesis, radiance fields, and reconstruction of geometry, scenes, or surfaces. A qualifying observation-based agentic, real-to-sim or simulation-model study also establishes reconstruction context. This includes engineering drawings converted to CAD programs and filmed interactions converted into simulator episodes. The rules appear in [build_weeks.py](build_weeks.py).
- Use one record per base arXiv ID. Assign a paper to the UTC week of its initial submission, from `versions[v1].created` in the snapshot and `published` in the arXiv Atom records. Weeks start on Monday and end on Sunday. The initial dataset ends **November 29, 2026**. The current data file records its last covered day in `source.lastWeekEnd`.
- Match terms against the title and abstract available in the snapshot or API response. These texts may include changes after the initial submission, so an early match can reflect a later revision. `firstObserved` means the earliest matching record in this corpus. Use separate sources to establish the historical origin of a method.

For NeRF, 3DGS, and 4DGS, matches earlier than the corresponding reference paper receive an additional original-version check. The builder fetches the matched paper's `v1` from the official Atom API. It keeps a match if the original title or abstract uses the same term and otherwise removes only that term's count. This check leaves the corpus denominator and the other term counts unchanged. The May 2023 Deceptive-NeRF and July 2023 NEAT records both gained 3DGS in later revisions. The audited IDs, outcomes, and retrieved page digests are in `source.earlyVersionAudit`. The check reviews early matches present in the input snapshot, so it does not recover terms that appeared in an original version and were later removed. [NeRF v1](https://arxiv.org/abs/2003.08934v1) · [3DGS, published July 26, 2023](https://doi.org/10.1145/3592433) · [4DGS v1](https://arxiv.org/abs/2310.08528v1) · [Deceptive-NeRF v1](https://arxiv.org/abs/2305.15171v1) · [NEAT v1](https://arxiv.org/abs/2307.10206v1)

## Series

The normalization converts Unicode compatibility characters, folds case, treats dashes as spaces, and collapses whitespace. Whole words and phrases count once per paper per term. **Depth** uses explicit depth-map, measurement, estimation, and RGB-D phrases to reduce matches about network depth. **SDF** excludes the `truncated signed distance` expansion, while a paper mentioning standalone SDF and TSDF can qualify for both. **3DGS** and **4DGS** use explicit dimensional names and acronyms. The labels and exact patterns are in [build_weeks.py](build_weeks.py).

**Agentic inverse graphics** tracks a general-purpose multimodal model or coding agent making reconstruction decisions from visual evidence. These can be a scene program, an asset and its pose, a support relation, a joint, or material parameters. A study can qualify through a demonstrated generalist baseline. The visual experiment in the original GraphDreamer appendix, for example, uses GPT-4V to recover a scene graph and approximate object locations. [GraphDreamer, appendix C](https://arxiv.org/html/2312.00093v1#A3)

**Real-to-sim** tracks the task of building or fitting a simulator counterpart to an observed real scene, object or interaction. **Simulation models** tracks a representation recovered from observations that can be executed in a simulator, such as a jointed asset or a deformable body with fitted material parameters. Drawings or rendered reference views can support the representation series. Real-to-sim additionally requires a real referent. The two series overlap with agentic reconstruction when the agent contributes to building that counterpart. [Definitions and study examples](agentic-inverse-graphics.md)

For these three series, the matcher combines explicit roles in the metadata with individually reviewed studies keyed by base arXiv ID. The review records cover experiments described only in the full paper, distinguish the task from the output, and remove ambiguous matches such as tactile image style transfer. Qualifying work with different terminology or insufficient detail in its metadata can remain uncounted. The series measure coverage within the sampled arXiv categories. [Reviewed IDs and matching rules](build_weeks.py)

Every record in [weeks.json](weeks.json) pairs a UTC Monday (`date`) with the corpus paper count (`n`) and a vector of integer term counts (`c`) in the order listed under `terms`. Each paper contributes at most once to each matching term and can contribute to several terms.

The trend charts pool counts in non-overlapping periods aligned to Monday, January 4, 2016, including periods before that date. A point sits halfway through the included weeks. The default period is 13 weeks. The first and last periods include only the selected weeks. With multiple terms in view, a band shows its share of all term mentions on that page or in that category. In a single-term category, the band shows the share of all corpus papers in that period mentioning the term. Periods with no matching mentions have no share. The tooltip reports the pooled paper count for that term. The early corpus is sparse, and the sample covers only the arXiv categories and terms described above.

### How the terms are classified

| Role in the atlas | Weekly series |
| --- | --- |
| Research fields | Photogrammetry, dynamic scene reconstruction |
| Inference tasks | Structure from motion, multi-view stereo, shape from shading, SLAM, real-to-sim |
| Method families | Agentic inverse graphics |
| Cross-cutting topic | Depth & RGB-D, including observations, estimation and supervision |
| Geometry and motion representations | Point clouds, meshes, voxel grids, SDF, TSDF, scene flow |
| Appearance and dynamic scene representations | NeRF, 3DGS, 4DGS |
| Physics and interaction representations | Simulation models |

The chart groups describe each term’s role. The archive’s older `family` field records broad subject tags such as capture or motion. SfM and MVS name estimation tasks here. A paper can tackle either task with a particular pipeline. The dynamic scene series also matches papers that mention dynamic objects or non-rigid motion in a reconstruction context. [ISPRS definition of photogrammetry](https://www.isprs.org/society/) · [Structure-from-Motion Revisited](https://openaccess.thecvf.com/content_cvpr_2016/html/Schonberger_Structure-From-Motion_Revisited_CVPR_2016_paper.html) · [MVSNet](https://arxiv.org/abs/1804.02505)

Scene flow describes the 3D motion of scene points. The representation chart groups NeRF and Gaussian splatting by the scene models they encode. The mesh and voxel series include meshing and voxelization vocabulary. [Three-Dimensional Scene Flow](https://publications.ri.cmu.edu/three-dimensional-scene-flow-2) · [NeRF](https://www.matthewtancik.com/nerf) · [3D Gaussian Splatting](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/)

The relationship map groups techniques by how they reconstruct a scene. For example, volumetric depth fusion integrates observations into a distance volume, and the same principle can be used for rigid and deforming surfaces. Each line describes a documented use of its representation. The papers behind it are listed together. A method can combine several techniques. Links to trends open the corresponding vocabulary series, including the broader Depth & RGB-D series for depth maps. [DynamicFusion](https://openaccess.thecvf.com/content_cvpr_2015/papers/Newcombe_DynamicFusion_Reconstruction_and_2015_CVPR_paper.pdf)

## Sources and reproduction

The historical input is Cornell's arXiv metadata snapshot, pinned to Hugging Face mirror revision `c428226b689a0e17db2cd55265133b9eca15d97f`. The snapshot contributes submissions before October 19, 2026. ArXiv's official Atom API supplies complete UTC weeks from October 19 onward. Checks cover snapshot shard count, snapshot row count, unique IDs, complete pagination, and per-record week bounds. The generated source metadata includes the Atom page digests and the partial overlap with the historical snapshot. [Cornell distribution](https://www.kaggle.com/datasets/Cornell-University/arxiv) · [Pinned mirror](https://huggingface.co/datasets/librarian-bots/arxiv-metadata-snapshot/tree/c428226b689a0e17db2cd55265133b9eca15d97f) · [arXiv Atom API](https://info.arxiv.org/help/api/user-manual.html)

### Weekly updates

Run [update_weeks.py](update_weeks.py) next to [build_weeks.py](build_weeks.py) and the existing aggregate. It needs Python 3.11+ and the standard library. The same commands work in the project checkout or the downloaded site bundle.

```bash
atlas_data=atlas-data
if [ ! -f "$atlas_data/update_weeks.py" ]; then atlas_data=data; fi
python -B "$atlas_data/update_weeks.py" --input "$atlas_data/weeks.json"
```

The updater queries each missing Atom-era week and refreshes the three most recent complete UTC weeks. A Monday night schedule in `Asia/Shanghai` allows the preceding UTC week to finish. ArXiv indexing can lag, so the following runs recheck the same recent weeks and incorporate late records. Use `--refresh-weeks N` to widen the backfill window. A fresh temporary cache is the default. For an exact test, pass `--as-of YYYY-MM-DD` and `--atom-cache /path/to/cached/responses`.

An update retains the pinned snapshot, the early-version audit, and the provenance of unchanged weeks. It recomputes counts and provenance for changed weeks, and writes the aggregate atomically after all requested queries pass validation. A failed or unexpectedly empty feed leaves the existing JSON intact. An identical result leaves the file unchanged. Rebuild the full snapshot if the term-matching rules change, so all weeks use the same rules.

### Full historical rebuild

From the project root or the root of the downloaded site bundle, fetch the 11 Parquet shards (2.70 GB) outside the checkout and run the builder with Python 3.11+.

```bash
atlas_cache="$(mktemp -d "$PWD/../atlas-arxiv.XXXXXX")"
atlas_revision=c428226b689a0e17db2cd55265133b9eca15d97f
atlas_data=atlas-data
if [ ! -f "$atlas_data/build_weeks.py" ]; then atlas_data=data; fi
atlas_checksum="$PWD/$atlas_data/snapshot-sha256.txt"
for i in $(seq 0 10); do
  filename="$(printf 'train-%05d-of-00011.parquet' "$i")"
  curl --fail --location --retry 2 \
    "https://huggingface.co/datasets/librarian-bots/arxiv-metadata-snapshot/resolve/$atlas_revision/data/$filename" \
    --output "$atlas_cache/$filename"
done
(cd "$atlas_cache" && sha256sum --check "$atlas_checksum")
python -m pip install pyarrow==22.0.0
python "$atlas_data/build_weeks.py" --snapshot-dir "$atlas_cache" \
  --atom-cache "$atlas_cache/atom" --atom-start 2026-10-19 --as-of 2026-12-07
```

The builder caches fetched Atom pages outside the checkout. Keeping the cache preserves the inputs for an exact rerun. A later fresh query can return revised titles, abstracts, or categories. The published atlas includes the weekly aggregates, the matching rules and citations. The reviewed arXiv IDs in the builder identify the full-paper evidence for the generalist series.
