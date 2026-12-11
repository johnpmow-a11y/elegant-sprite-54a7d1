# Multi-character visual consistency — implementation gate

Status: candidate model selected for a controlled local test; no GPU test, model download, paid service, or production render has been run.

## Current verified project behavior

- The current bundled Wan 2.2 TI2V-5B API graph has one `LoadImage` node connected to one `Wan22ImageToVideoLatent.start_image` input.
- The current worker's `attach_character_reference_image` accepts exactly one reference record per scene and replaces that single `LoadImage` placeholder.
- The Studio currently routes a scene with a saved reference through that one-image I2V path. The first eligible character is the visual anchor; other characters are text-conditioned.
- This does not guarantee that two or more independently referenced characters remain recognizable while appearing together or interacting.

## Model research and decision

### Primary local candidate: Qwen-Image-Edit-2509

The official Qwen model card documents multi-image editing for combinations including person + person and person + scene, with its stated optimal input range of one to three images. It supplies a Diffusers example that passes a list of separate images. The model is Apache-2.0 licensed.

The official ComfyUI workflow template provides a local FP8 workflow with three image input sockets and the `TextEncodeQwenImageEditPlus` conditioning node. The published model files are approximately:

- Diffusion model: 19.03 GB
- Qwen 2.5 VL FP8 text encoder: 8.74 GB
- VAE: 242 MB
- Total: approximately 28.01 GB decimal (about 26.1 GiB), excluding ComfyUI, runtime, temporary files and outputs.

Reserve at least 30 GiB of free scratch space before downloading. This is a disk budget, not a GPU-memory guarantee. The existing Kaggle notebook's actual available disk and GPU must be measured at runtime. Do not infer compatibility from the model file sizes.

Sources:
- Qwen model card and multi-image examples: https://huggingface.co/Qwen/Qwen-Image-Edit-2509
- Official ComfyUI workflow template and exact model file sizes: https://github.com/Comfy-Org/workflow_templates/blob/main/templates/image_qwen_image_edit_2509.json
- ComfyUI example describing the 2509 edit model and its three image inputs: https://github.com/comfyanonymous/ComfyUI_examples/tree/master/qwen_image

### Later A/B candidate: Qwen-Image-Edit-2511

The official model card says 2511 improves character consistency and multi-person group-photo fusion, and its example also passes multiple images to `QwenImageEditPlusPipeline`. It is Apache-2.0 and a 20B-parameter BF16 model. However, this repository currently has a published ComfyUI model/template path for 2509, not a verified 2511 local ComfyUI API workflow. Keep 2511 as an A/B candidate until its local ComfyUI graph, quantized weights, disk needs, and GPU smoke test are verified.

Source: https://huggingface.co/Qwen/Qwen-Image-Edit-2511

### Not selected for commercial production yet: Qwen-Image-2.1

Qwen-Image-2.1 advertises up to ten reference images and a seven-billion-parameter visual generation component, but its model card uses the Qwen Research License Agreement rather than Apache-2.0. Do not use it in this commercial-oriented production pipeline until the license terms are reviewed and commercial use is confirmed.

Source: https://huggingface.co/Qwen/Qwen-Image-2.1

## Candidate architecture to validate

1. **Scene cast resolver** — resolve every on-screen character name against the selected project's character bible and private reference-image records. Fail closed on unknown names or cross-project paths.
2. **Reference-conditioned opening-frame stage** — use Qwen-Image-Edit-2509 with up to three separately loaded character portraits. The prompt must explicitly assign each reference to a named character and specify screen position, relative scale, pose, wardrobe, environment, camera and lighting. No contact-sheet collage and no hidden hosted API.
3. **Human visual approval** — show the generated opening frame to an administrator before video generation. The reviewer confirms every intended character is present, distinguishable, and correctly dressed. Rejected frames are not passed to Wan.
4. **Single-frame Wan I2V handoff** — pass the approved complete scene frame into the existing single-image Wan 2.2 I2V input. This is a coherent group-scene anchor, not proof that Wan has independent per-character identity embeddings.
5. **Shot continuity** — preserve the approved character bible and opening-frame reference across the shot. For later shots, use approved scene frames as continuity anchors and review identity drift.

### More than three characters

2509's documented best range is one to three references. Do not silently drop or combine extra character portraits. For scenes with more than three referenced cast members, block the automatic reference-conditioned route until a separately validated strategy is selected. Possible future options include 2511 testing, staged group-frame construction with human review, or a commercially cleared model with a higher reference limit. A multi-step composition can itself introduce identity drift and is not assumed to work.

## Read-only preflight now in the branch

- `preflight-qwen-multiref.py` checks the three expected model files, available scratch disk, visible NVIDIA GPU and required ComfyUI nodes.
- It does not download weights, install packages, contact Supabase, start ComfyUI, read secrets, or submit jobs.
- It reports a recommended 30 GiB free-disk threshold and actual GPU inventory but deliberately does not invent a VRAM minimum.
- Passing the preflight only means the environment is ready for a manual smoke test. It does not prove the model loads, fits GPU memory, or generates a good group image.

Run it only in an already available owner-controlled environment after the model files have been installed by an explicitly approved step:
```bash
python preflight-qwen-multiref.py --comfy-dir /path/to/ComfyUI --scratch-dir /path/to/scratch --comfyui-url http://127.0.0.1:8188
```

## Required acceptance tests before production integration

- A scene with two named, separately referenced characters produces one opening frame in which both appear together (not a collage).
- A three-character scene places all three in the same coherent environment and preserves distinct clothing/appearance.
- Close interaction (conversation, handoff, walking together) does not merge, duplicate, or swap identities.
- Each character is checked against the selected project's reference and character bible by human visual review.
- The approved frame is passed to the I2V graph and the resulting clip is inspected for face, hair, wardrobe, and cast-count drift.
- A missing reference, wrong-project reference, invalid image, failed approval, or more-than-three-reference scene blocks the route rather than silently falling back to text-only generation.
- GPU memory, render time, disk use, and full video decode are measured on the actual owner-controlled GPU before capacity estimates are updated.

## Other candidate paths and why none is enabled yet

- **Wan VACE positioned references:** useful for anchoring different points in a timeline; not accepted as proof that two characters remain simultaneously identifiable in one frame.
- **Wan Animate 14B / reference conditioning:** a separate, heavier animation workflow with additional dependencies and hardware requirements. It is not a drop-in replacement for the project's TI2V-5B graph and has not been tested on the available GPU.
- **Per-character LoRA training:** potentially useful for recurring characters, but requires a curated training set, training infrastructure, storage, licensing checks, and a separate validation process. It is not a free, instant switch.
- **Hosted image/video APIs:** not enabled. They can incur charges and would violate the current no-spend boundary without explicit approval.

## Safety and cost boundary

This work is repository design and read-only preflight only. Do not download multi-gigabyte models, install custom nodes, start Kaggle, submit GPU jobs, call paid image/video providers, spend credits, or deploy without the user's explicit approval. No output from this plan is a completed or playable scene.

## Scene cast resolver added (code-only, not production-enabled)

The branch now includes `scene_cast_resolver.py` and `test_scene_cast_resolver.py`.

The resolver is a pure validation layer for a future scene manifest. It preserves screenplay cast order and fails closed when:
- the selected project ID is invalid;
- the scene cast is empty, duplicated, or larger than three;
- a named character is absent from the selected project's character bible;
- any on-screen character lacks a saved reference;
- a reference is duplicated, belongs to another project, has an unsafe path, or has a MIME/extension mismatch; or
- the reference manifest contains a character who is not in the scene.

It returns a name-to-reference mapping in screenplay order and carries the corresponding character-bible record forward for prompt construction. This resolver remains a standalone validation helper; the current worker's approved-frame handoff independently revalidates the saved manifest, project scope, and scene cast before attaching a PNG. The resolver is not yet called by a Qwen generation worker and does not itself create images.

## Official Qwen workflow inspection

The official Comfy-Org 2509 template has three distinct image inputs exposed by its image-edit subgraph, and its internal `TextEncodeQwenImageEditPlus` node has `image1`, `image2`, and `image3` sockets. The published workflow is a ComfyUI canvas export with a nested subgraph, not a ready-to-submit API prompt graph. Do not pass the canvas JSON directly to the worker or assume the wrapper node is registered as a runtime node.

The repository now has a topology-derived API-format graph builder and a read-only `/object_info` validator, but the graph has not yet been checked against the exact ComfyUI runtime installed on the owner's GPU host. The live schema validator must pass before generation. No Qwen graph has been submitted to `/prompt`, no Qwen model weights have been downloaded, and no opening-frame image has been generated by this pipeline.

## API-format graph builder and live schema gate added (not production-enabled)

The branch now contains:
- `build_qwen_multiref_workflow.py`: creates a ComfyUI API-format prompt graph using one, two, or three separate `LoadImage` nodes. The same image inputs are wired into both the positive and negative `TextEncodeQwenImageEditPlus` nodes, matching the official template topology. The positive prompt maps each reference image to its named character and includes the character-bible identity fields. Optional image2/image3 inputs are omitted when not used; no placeholder portrait is substituted for an absent person.
- `test_build_qwen_multiref_workflow.py`: checks 1/2/3 image wiring, distinct LoadImage nodes, named identity prompt mapping, and fail-closed invalid input handling.
- `validate_qwen_api_graph.py`: checks graph node availability, exact input names, required inputs, and node-link integrity against a live ComfyUI `/object_info` response.
- `validate-qwen-api-graph-live.py`: read-only command that checks one-, two-, and three-reference graphs against a running ComfyUI `/object_info`. It never submits to `/prompt`, loads models, or generates images.
- `qwen_opening_frame_runner.py`: opt-in GPU command that loads the selected project's saved character bible and reference images, validates the generated Qwen graph against the running ComfyUI `/object_info`, uploads each reference to ComfyUI, submits one Qwen still-image job, waits for the PNG, validates its signature/size, uploads it to private Supabase Storage, and registers a pending review record through the authenticated Netlify `drama-episodes` function. It cleans up the private PNG if registration fails. It does not approve frames or start Wan video generation.
- `test_qwen_opening_frame_runner.py`: tests project/cast resolution, missing references, exact placeholder replacement, and PNG validation. CI compiles the runner and discovers these tests.
- The Qwen preflight now checks every graph node used by the builder, not only the model loader and text encoder.
- CI compiles the new graph builder and validators, and its existing `test_*.py` discovery will collect their unit tests.

Important limit: this is a topology-derived API graph, not yet confirmed against the exact ComfyUI runtime installed in the owner's environment. The runner performs a live `/object_info` validation before it uploads references or submits a prompt, and stops if validation fails. The exact Qwen graph still needs a free-GPU smoke test and visual review. No GPU run or generation has taken place.

## Opening-frame approval storage migration applied and verified

`supabase/migrations/202612080001_aam_drama_opening_frame_approvals.sql` creates a private approval record table with project-scoped frame paths, one-to-three reference manifest constraints, scene/episode association, and pending/approved/rejected state requirements. RLS is enabled and direct anon/authenticated access is revoked; server-side service-role functions are intended to own this data.

The migration `202612080001_aam_drama_opening_frame_approvals.sql` has been applied to the existing Supabase project `ftwhcqrtmfxdzokmudvu`. A read-only verification confirmed the table exists, RLS is enabled, service-role grants are present, direct anon/authenticated grants are absent, and the `aam-social-media` bucket remains private. The Netlify `drama-episodes` function includes server-side registration, list, and review actions, and the admin studio has a pending-frame visual review panel. Registration expects a project-scoped PNG already present in the private storage bucket. The opt-in Qwen runner can create and privately register that PNG, but it still requires Qwen models/nodes installed on a GPU host, the latest Netlify function deployed, and private environment variables including an administrator session token. No GPU runtime has been configured or invoked here.

The Wan worker now has an approved-frame attachment path. It accepts only an approved database row whose project, episode, scene number, ordered cast, and reference manifest match the queued scene; it downloads and validates the private PNG before uploading it to ComfyUI. The scene enqueue endpoint independently checks the approved record and rejects mismatched scene/cast metadata. Full-screenplay and individual-scene queueing now select an approved frame only when episode, scene number, and ordered character names match exactly. The legacy single-character image path remains separate and unchanged.

Remaining gates: deploy the updated Netlify function through the owner's normal process; install the required Qwen model files and node pack on a GPU host; pass the live `/object_info` check; then perform an explicitly approved, cost-free GPU smoke test if a free GPU is available. The Supabase migration is applied; no GPU generation, model download, or paid job has taken place.


## Hardware qualification finding — two Tesla T4 GPUs

The owner's last verified Kaggle inventory was two Tesla T4 devices with approximately 15 GiB each. VRAM is per-device; these cards do not combine into one 30 GiB device. The existing Wan 2.2 TI2V-5B route remains blocked by its single-device 24 GiB requirement.

Qwen-Image-Edit-2509 remains a candidate for the **still opening-frame stage only**, not a proven T4 solution. The official ComfyUI guide identifies it as a 20B image-edit model and publishes the FP8 diffusion model, FP8 text encoder and VAE, but does not establish a minimum VRAM guarantee for this exact local API graph. A community Hugging Face discussion describes getting a related Qwen Image Edit 4-bit Diffusers pipeline onto a 16 GB GPU by manually placing the text encoder on CPU and enabling model CPU offload. That is a different quantized model and execution stack; it is not evidence that this repository's FP8 ComfyUI graph will load or run on a 15 GiB T4.

Therefore:
- Do not treat the two T4 cards as one larger GPU.
- Do not download the Qwen FP8 files or launch a Qwen job on the basis of the community 16 GB anecdote.
- Do not substitute an unverified 4-bit repack, hosted API, or Wan 2.1 text-only path and claim character consistency.
- A viable route must first pass an actual no-cost model-load and one-image smoke test on the exact hardware/runtime, followed by the multi-reference visual acceptance tests. That test has not been run.
- A fully finished episode also needs a compatible video-generation route; passing a Qwen still-image test alone would not satisfy the 600-second episode requirement.

Sources reviewed: the official [ComfyUI Qwen-Image-Edit guide](https://docs.comfy.org/tutorials/image/qwen/qwen-image-edit) and a community [16 GB offload discussion](https://huggingface.co/ovedrive/qwen-image-edit-4bit/discussions/4). These support the distinction above, not a claim of T4 compatibility.


## Correction: ComfyUI-native Wan 2.2 TI2V-5B offloading

The previous 24 GiB guard incorrectly applied the standalone Wan inference requirement to the repository's ComfyUI-native workflow. ComfyUI's official Wan 2.2 guide states that the 5B hybrid TI2V model should fit well on 8 GB VRAM with ComfyUI native offloading. The exact workflow in this repository uses the matching `wan2.2_ti2v_5B_fp16.safetensors` ComfyUI repackaged model, FP8 UMT5 encoder, Wan 2.2 VAE, and `Wan22ImageToVideoLatent` node. Thus a single Tesla T4 with ~15 GiB is a plausible candidate for a low-resolution test; this is not yet a verified render or guarantee of runtime stability.

The notebook's pre-download hardware floor is therefore corrected to 8 GiB per individual GPU, following the official ComfyUI-specific guidance. The two T4s still do not pool memory; only one device needs to meet the floor. The test remains opt-in, and no download or GPU job is started by this code change. The exact current workflow uses 480x832, 121 frames, 24 fps, and 20 sampling steps; first validation should use a separately reviewed short low-resolution test rather than a production queue job.

Official reference: https://docs.comfy.org/tutorials/video/wan/wan2_2


## Studio-to-worker queue handoff — fail-closed correction

The Studio already looks up approved opening frames by exact project, episode, scene number, and ordered character manifest, then attaches the approved frame ID and cast list to the Wan I2V workflow. The private registration/review endpoint and GPU worker independently revalidate project, episode, scene, approval status, cast order, and saved character-reference manifest before attaching the PNG to ComfyUI.

A queueing gap was identified: before this correction, if a multi-character scene had no matching approved frame, the Studio could fall back to one lead-character reference or plain text-to-video. The server endpoint also accepted a multi-character scene with no approved-frame metadata. This undermined the identity gate.

The active safety branch now:
- blocks full-screenplay queueing before the first scene insert if any scene with more than one named character lacks its exact approved group frame;
- blocks the individual-scene Studio action when a multi-character scene lacks its exact approved group frame;
- returns HTTP 409 from the server-side queue endpoint for any multi-character scene without approved group-frame metadata, preventing clients from bypassing the UI;
- replaces the previous test that allowed multi-character text-to-video fallback with a test asserting rejection and no database insert;
- reports approved group-frame use accurately in the individual-scene status message.

This is a source-level correction only. Tests have not yet been executed, CI status must be checked, and no deployed site, Supabase data, Kaggle notebook, GPU worker, or rendered video has been changed. The group-frame stage still depends on a successful Qwen still-image generation and human approval; the Wan clip still needs a real GPU test and visual acceptance review.


### Individual-scene cast completeness

The individual-scene Studio form now has an explicit comma-separated on-screen character field, including silent characters, and saves/restores it with the local scene draft. If left blank, the UI derives the cast from dialogue speakers for backward compatibility. The server rejects an empty cast and rejects any dialogue speaker omitted from an explicitly supplied cast. This prevents a group scene from being incorrectly classified as a single-character shot just because one character is silent. The scene cast remains limited to three for this group-frame route.


### Qwen GPU safety gate — December 2026

The Qwen runner previously submitted to ComfyUI after checking only node schemas; it did not inspect the local GPU inventory first. That could send a 20B-class FP8 image-edit graph to a device with insufficient memory. The runner and read-only preflight now require **one** GPU with at least 24 GiB free VRAM before reporting Qwen ready or submitting any ComfyUI prompt. Memory from multiple devices is never summed. This 24 GiB threshold is a conservative project safety policy, not a published Qwen minimum; passing it still requires an actual model-load and visual smoke test.

The last verified Kaggle hardware was two Tesla T4 GPUs with roughly 15 GiB each. That setup fails this gate, so the Qwen opening-frame runner will stop before making network requests, uploading reference images to ComfyUI, or submitting a generation. This deliberately means group-frame generation remains unavailable on the current T4 pair until a compatible single-device route is validated. No model download or GPU job is authorized by this change.



## Lower-memory fallback investigation — SD 1.5 + masked IP-Adapter

The best next still-image candidate for the existing two-T4 host is a separate SD 1.5 workflow using ComfyUI IP-Adapter attention masks, rather than trying to force the 2509 Qwen graph onto 15 GiB devices.

Why this is a credible candidate:
- The SD 1.5 inference checkpoint has an EMA-only distribution of about 4.27 GB; this is materially smaller than the ~28.01 GB Qwen 2509 model-file set. Model size does not equal runtime VRAM, so it is not a fit guarantee.
- The ComfyUI IP-Adapter implementation explicitly documents applying separate attention masks to separate reference images, including an example with two references masked to different halves of one output. Each masked region is influenced by its own reference while the remaining area follows text conditioning.
- The FaceID Plus v2 SD 1.5 adapter file is about 157 MB, with a companion LoRA about 51 MB. FaceID adds a face-identity signal; the mask is still needed to localize each character's influence.
- SD 1.5's CreativeML OpenRAIL-M license permits use subject to its use-based restrictions; the actual model card/license must be checked before commercial production.

Proposed controlled graph (not yet implemented or run):
1. Load one SD 1.5 checkpoint in FP16 with ComfyUI low-VRAM/offload support.
2. Load two or three distinct character references, each through its own FaceID/IP-Adapter conditioning path.
3. Give each character a separate full-canvas spatial attention mask (left/right or planned screen regions); never combine portraits into a contact sheet.
4. Apply scene-wide text conditioning for location, camera, lighting, wardrobe and interaction, with per-character text describing position, action and clothing.
5. Generate one still frame, then run automated face/cast-count checks where available and require administrator visual approval. A frame that swaps, duplicates, omits or merges a character is rejected.
6. Only after still-frame approval, pass that frame to the separately gated video I2V stage. This still-image candidate does not itself solve temporal identity drift.

Important limitations:
- Separate spatial masks are documented, but that does not prove that multiple FaceID Plus v2 paths compose correctly in the exact installed ComfyUI/IPAdapter versions. The exact graph and node schemas must be checked first.
- A face embedding does not preserve every non-face feature (hair, body, wardrobe, tattoos, age, or full character design). The project character bible and visual review remain required.
- Characters who overlap, cross positions, touch, exchange objects, or occupy the same mask boundary are difficult cases. A left/right mask can leak or constrain poses; close-interaction scenes must be part of acceptance testing.
- SD 1.5 may deliver lower detail and less cinematic fidelity than the Qwen/SDXL route. This is a candidate for identity-controlled opening frames, not an automatic replacement for the project's quality target.
- The 15 GiB T4 fit is plausible, not verified. Do not add a 16-GiB/15-GiB hard-coded assumption or remove the Qwen gate. Measure peak allocated/reserved VRAM on one T4 during a one-frame smoke test before any Studio integration.

Required next validation, only after explicit approval to use an already available GPU session:
- Check current ComfyUI and IPAdapter node versions and their live /object_info schemas.
- Confirm exact SD 1.5 checkpoint, FaceID adapter, companion LoRA, CLIP vision encoder and InsightFace dependency licensing/availability; calculate disk budget before any downloads.
- Build a minimal API-format graph for two references with non-overlapping masks; validate graph topology without submitting it.
- Then, if authorized, run a single low-resolution still test on one T4 and record peak VRAM, runtime, output dimensions and errors.
- Visual acceptance: two known characters side-by-side; three-character group; two characters facing each other; close interaction/object handoff; profile/three-quarter views; wardrobe and signature-feature preservation; no identity swaps/duplicates/omissions.
- No more-than-three cast, no production queue, no Wan video handoff, and no Studio button until the above passes.

Sources inspected:
- ComfyUI IPAdapter implementation and documented separate attention masks/two-reference example: https://github.com/cubiq/ComfyUI_IPAdapter_plus
- FaceID Plus v2 SD 1.5 adapter file listing and size: https://huggingface.co/h94/IP-Adapter-FaceID/tree/main
- ComfyUI model registry's SD 1.5 FaceID adapter entry and listed size: https://github.com/Comfy-Org/ComfyUI-Manager/blob/main/model-list.json
- SD 1.5 EMA-only checkpoint size and CreativeML OpenRAIL-M license reference: https://huggingface.co/coreml-community/coreml-stable-diffusion-v1-5

Status: research candidate only. No model files downloaded, no custom nodes installed, no GPU session started, no graph submitted, no image generated, no Supabase/production data changed.


## License correction and commercial-safe fallback narrowing — December 2026

A license review found that the earlier FaceID Plus v2 suggestion is not acceptable for this commercial-oriented project: the IP-Adapter-FaceID model card says its FaceID models are research-only and not intended for commercial use, and InsightFace pretrained models are also non-commercial research only. Do not download, install, or use FaceID Plus v2 or the public InsightFace model pack for production unless separate commercial licenses are obtained and reviewed.

The fallback candidate is therefore narrowed to SD 1.5 + standard IP-Adapter Plus (not FaceID) + separate attention masks:
- The ComfyUI IPAdapter Plus README documents two separate reference images with left/right attention masks in one output.
- The standard h94/IP-Adapter model repository is marked Apache-2.0; the SD 1.5 Plus adapter is a separate ~98.2 MB safetensors file. Use the safetensors file rather than pickle-based .bin where supported.
- The SD 1.5 checkpoint is marked CreativeML OpenRAIL-M. It is not an unrestricted license; retain its use-based restrictions and review the exact model source/terms before commercial deployment.
- This route uses visual/CLIP reference conditioning, not a dedicated face-recognition identity embedding. It may help preserve clothing, hairstyle, pose and general appearance, but identity fidelity is weaker/less direct than FaceID and is not guaranteed. It must not be described as guaranteed character identity.

Candidate dependency footprint to budget (not an install instruction):
- SD 1.5 FP16 checkpoint: about 2.1 GB; FP32 EMA-only checkpoint about 4.27 GB.
- IP-Adapter Plus SD 1.5 safetensors: about 98.2 MB.
- CLIP Vision ViT-H encoder and ComfyUI/IPAdapter dependencies: additional storage and runtime memory; determine exact ComfyUI model file and size from the selected official model source before any download.
- ComfyUI_IPAdapter_plus custom node: required for attention-mask node graph. Its FaceID-only InsightFace dependency must not be installed for this standard IP-Adapter route.

Static graph design still requires a fresh exact-version /object_info schema and workflow inspection. Do not invent API node names/inputs from the README. The exact multi-reference composition graph has not yet been built or validated in this repository. First build a schema-derived two-reference graph using standard IP-Adapter Plus with two independent attention masks; then validate all links and model paths without submitting it.

Commercial-use gate:
- Standard IP-Adapter model repository Apache-2.0: https://huggingface.co/h94/IP-Adapter
- IPAdapter Plus attention masking and two-reference example: https://github.com/cubiq/ComfyUI_IPAdapter_plus
- FaceID research-only restriction (excluded): https://huggingface.co/h94/IP-Adapter-FaceID
- SD 1.5 checkpoint license is CreativeML OpenRAIL-M: https://huggingface.co/Comfy-Org/stable-diffusion-1.5

Status: this is a corrected research candidate only. No downloads, installs, GPU sessions, ComfyUI submissions, image generation, Supabase writes, or deployment occurred.


## Standard IP-Adapter Plus topology inspection

The upstream ComfyUI_IPAdapter_plus source and its regional-conditioning example were inspected after the license correction. This confirms the standard (non-FaceID) node path is technically expressible:
- `IPAdapterUnifiedLoader` has a non-FaceID preset named `PLUS (high strength)` and returns a patched MODEL plus an IPADAPTER bundle containing CLIP Vision and adapter models.
- `IPAdapterAdvanced` accepts a separate IMAGE and optional `attn_mask` for each application and returns a patched MODEL.
- The simplest two-character candidate graph is: CheckpointLoaderSimple -> IPAdapterUnifiedLoader; then two IPAdapterAdvanced nodes chained in order, both receiving the same IPADAPTER bundle, with character A image + mask A on the first and character B image + mask B on the second; then KSampler. The standard loader path does not require FaceID or InsightFace.
- The upstream regional-conditioning example uses `IPAdapterRegionalConditioning` and `IPAdapterCombineParams` to combine multiple image/mask pairs, but that example is a UI canvas workflow export, not an API-format prompt graph.

This source inspection establishes available node classes and inputs in the upstream extension source, not that the exact version is installed in the owner's ComfyUI environment. The project must pin a reviewed extension commit, inspect the installed `/object_info`, and validate the API graph before any submission. Also inspect the loader's automatic model/CLIP-Vision file selection to ensure it selects SD 1.5 Plus, not SDXL or a FaceID preset. No custom node was installed and no graph was submitted.

The standard IP-Adapter route is now the only candidate in this branch for a commercial-use review; FaceID is explicitly excluded pending separate commercial rights. Even with the two masks, reference influence is regional rather than a hard identity lock. If the visual acceptance tests fail, do not route multi-character scenes through this candidate.


## Pinned standard IP-Adapter Plus source contract — December 2026

The upstream extension source was re-read at immutable commit `a0f451a5113cf9becb0847b92884cb10cbdec0ef` (2025-04-14). Its README explicitly says the project is in maintenance-only mode. Treat this as a reproducible candidate dependency, not a guarantee of compatibility with a newer ComfyUI checkout.

Source-level contract at that exact commit:

- `IPAdapterUnifiedLoader` required inputs: `model` (MODEL) and `preset`; its supported standard preset string is exactly `PLUS (high strength)`. It returns `model` and `ipadapter`.
- `IPAdapterAdvanced` required inputs: `model`, `ipadapter`, `image`, `weight`, `weight_type`, `combine_embeds`, `start_at`, `end_at`, and `embeds_scaling`. Optional inputs include `attn_mask` (MASK), `image_negative`, and `clip_vision`. It returns one patched MODEL.
- The loader determines SD1.5 versus SDXL from the incoming checkpoint model class. For this candidate, the checkpoint must actually be SD1.5 and the selected preset must resolve to the SD1.5 Plus adapter/ViT-H encoder pair.
- README file names for the standard route are `ip-adapter-plus_sd15.safetensors` under `models/ipadapter` and `CLIP-ViT-H-14-laion2B-s32B-b79K.safetensors` under `models/clip_vision`. The checkpoint is a separate SD1.5 FP16 file. Do not install FaceID files, FaceID LoRAs, InsightFace, or its pretrained model pack for this route.
- The source contract confirms that the adapter node accepts a mask; it does not establish that sequential masks yield independent, non-leaking character identity regions in generated images.

Candidate API graph shape, still unvalidated:
1. `CheckpointLoaderSimple` with a verified SD1.5 FP16 checkpoint.
2. `IPAdapterUnifiedLoader` with exact preset `PLUS (high strength)`.
3. First `IPAdapterAdvanced`: loader model + loader IPADAPTER + character A image + mask A.
4. Second `IPAdapterAdvanced`: first node's patched MODEL + same loader IPADAPTER + character B image + mask B.
5. Standard SD1.5 positive/negative conditioning, latent, sampler and decode/output nodes.

The exact API input names and available mask-construction nodes must still be taken from the owner's live `/object_info`, not inferred from this Python source. In particular, do not assume a UI canvas workflow export is an API prompt graph. Before a graph builder is committed, add a schema fixture from a real, versioned ComfyUI runtime and test every node/input/link against it. The pinned extension itself must be installed only into an explicitly approved temporary runtime; no automatic install or model download is added to the default notebook.

Pinned source: https://github.com/cubiq/ComfyUI_IPAdapter_plus/tree/a0f451a5113cf9becb0847b92884cb10cbdec0ef

Status: exact upstream source inputs and model naming have been inspected, but the extension has not been installed, the live ComfyUI schema has not been captured, and no API graph has been built, submitted, or rendered. The route remains a research candidate, not a production-ready feature.
