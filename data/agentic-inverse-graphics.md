# Agentic inverse graphics

Give a multimodal model a photograph or video and ask it to reconstruct what the camera saw. The model can write a Blender program that sets the camera, builds the geometry and assigns materials. It can then render its work, compare the result with the reference and revise the program. For a single photograph, unseen surfaces and absolute scale can remain ambiguous even when the original view matches well. [Explore the weekly series](https://leng-mx.github.io/reconstruction-atlas/#term-mllm-reconstruction)

| Study | Visual input | What the model produces |
| --- | --- | --- |
| OpenECAD · June 2024 | Three views of a CAD part | A baseline gives GPT-4o the views and asks it to write sketch and solid-construction commands. The authors also evaluate their own fine-tuned models. [First version](https://arxiv.org/abs/2406.09913v1) |
| IR3D-Bench · NeurIPS 2025, Datasets and Benchmarks | One scene image | An executable scene. The benchmark evaluates geometry, spatial relations and appearance separately. [Proceedings](https://proceedings.neurips.cc/paper_files/paper/2025/hash/0ac5ec73577646c2a5b3dded72b9ecfd-Abstract-Datasets_and_Benchmarks_Track.html) |
| Thinking in Blender · June 2026 | One image | Claude Opus 4.7 writes and checks successive versions of a Blender scene, recovering geometry, materials and lighting in stages. [Paper](https://arxiv.org/abs/2606.02580) |
| LEGO-Anything · September 2026 | One scene image | A coding agent, including GPT-6 Astra in the evaluation, writes, executes and revises a Blender program. The resulting scene supports new views and object queries. [Paper](https://arxiv.org/abs/2609.36380) |
| 4DCodeBench · October 2026 | One video | GPT-6 and Claude agents write executable programs for moving scenes. The benchmark evaluates geometry, appearance and motion. [Paper](https://arxiv.org/abs/2610.03715) · [Experiments](https://4dcodebench.com/) |
| SceneWright · November 2026 | Calibrated photographs or a survey video | Coding agents reconstruct an editable outdoor scene. Results include sparse-view and dense-view tasks. [Paper](https://arxiv.org/abs/2611.40692) |

<details>
<summary>All studies in the November 29, 2026 archive (31)</summary>

Each paper below tests a general-purpose model on visual input. Some recover an entire scene. Others recover a specific part of it, such as the room layout in HARMONY or the joint structure in SPARK. Baseline experiments count even when the model fails to reproduce the target.

**2024**

- [OpenECAD](https://arxiv.org/abs/2406.09913)
- [Img2CAD (VLM-assisted conditional factorization)](https://arxiv.org/abs/2408.01437)
- [Articulate-Anything](https://arxiv.org/abs/2410.13882)
- [CAD-Assistant](https://arxiv.org/abs/2412.13810)
- [CAD-GPT](https://arxiv.org/abs/2412.19663)

**2025**

- [BlenderGym](https://arxiv.org/abs/2504.01786)
- [CAD-Coder (image-to-CAD evaluation)](https://arxiv.org/abs/2505.14646)
- [VideoCAD](https://arxiv.org/abs/2505.24838)
- [IR3D-Bench](https://arxiv.org/abs/2506.23329)
- [SPARK](https://arxiv.org/abs/2512.01629)
- [ReCAD](https://arxiv.org/abs/2512.06328)

**2026**

- [Vision-as-Inverse-Graphics Agent](https://arxiv.org/abs/2601.11109)
- [Zero-to-CAD](https://arxiv.org/abs/2604.24479)
- [CADBench](https://arxiv.org/abs/2605.10873)
- [Code-as-Room](https://arxiv.org/abs/2605.18451)
- [3DCodeBench](https://arxiv.org/abs/2606.01057)
- [Thinking in Blender](https://arxiv.org/abs/2606.02580)
- [3D-CoS](https://arxiv.org/abs/2606.10478)
- [OmniMech](https://arxiv.org/abs/2608.05539)
- [NeoWorld-Pro](https://arxiv.org/abs/2608.24212)
- [3DHarnessBench](https://arxiv.org/abs/2609.06535)
- [HARMONY](https://arxiv.org/abs/2609.26793)
- [LEGO-Anything](https://arxiv.org/abs/2609.36380)
- [4DCodeBench](https://arxiv.org/abs/2610.03715)
- [GATOR](https://arxiv.org/abs/2610.11215)
- [BlenderWorld](https://arxiv.org/abs/2610.23986)
- [SceneRig](https://arxiv.org/abs/2610.28585)
- [Learning to Code the World](https://arxiv.org/abs/2610.37046)
- [Parametric CAD Bench v3](https://arxiv.org/abs/2611.02659)
- [Frontier3DBench](https://arxiv.org/abs/2611.09017)
- [LightHarness](https://arxiv.org/abs/2611.24565)

</details>
