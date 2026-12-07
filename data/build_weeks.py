#!/usr/bin/env python3
"""Build weekly lexical document frequencies from arXiv metadata."""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from hashlib import sha256
import json
from pathlib import Path
import re
import sys
import time
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen
from xml.etree import ElementTree

SNAPSHOT = "librarian-bots/arxiv-metadata-snapshot"
REVISION = "c428226b689a0e17db2cd55265133b9eca15d97f"
SNAPSHOT_ROWS = 3_224_635
SNAPSHOT_SHARDS = 11
CATEGORIES = ("cs.CV", "cs.GR", "cs.RO", "eess.IV")
ATOM_API = "https://export.arxiv.org/api/query"
ATOM_BATCH = 500
ATOM_DELAY = 3.1
ATOM_NAMESPACES = {
    "a": "http://www.w3.org/2005/Atom",
    "os": "http://a9.com/-/spec/opensearch/1.1/",
}
WEEK = timedelta(days=7)
TIMEOUT = 60
DASHES = str.maketrans({char: " " for char in "-‐‑‒–—―−"})
BASE_ID = re.compile(r"v\d+$")
EARLY_VERSION_REFERENCES = {
    "nerf": (date(2020, 3, 19), "https://arxiv.org/abs/2003.08934v1"),
    "3dgs": (date(2023, 7, 26), "https://doi.org/10.1145/3592433"),
    "4dgs": (date(2023, 10, 12), "https://arxiv.org/abs/2310.08528v1"),
}

CONTEXT = re.compile(
    r"\b(?:photogrammetr\w*|structure from motion|multi ?view stereo|sfm|"
    r"simultaneous locali[sz]ation (?:and|&) mapping|slam|visual (?:inertial )?odometry|"
    r"shape from (?:motion|shading|silhouettes?|stereo|texture)|"
    r"novel view synthesi[sz]\w*|view synthesis|radiance fields?|"
    r"nerfs?|(?:[234] ?d) ?gs|gaussian splatting|gaussian surfels?|"
    r"volumetric (?:video|capture|fusion)|rgb ?d fusion|spatial mapping|scene mapping|"
    r"occupancy mapping|depth (?:estimation|completion|fusion|prediction|recovery)|"
    r"image based (?:3 ?d )?model(?:l)?ing|active (?:3 ?d )?reconstruction|"
    r"(?:3 ?d|4 ?d|scene|surface|shape|geometry|object|point clouds?|mesh(?:es)?|"
    r"volumetric|dense mapping) (?:\w+ ){0,2}reconstruc\w*|"
    r"reconstruc\w* (?:\w+ ){0,3}(?:3 ?d|4 ?d|scenes?|surfaces?|"
    r"geometry|shapes?|point clouds?|mesh(?:es)?))\b"
)


# The experiments in these papers run a general-purpose multimodal model on a
# visual or spatial reference. Some are baselines described only in the full paper.
# Match the base arXiv ID so a citation or a second method with the same name
# cannot inherit the original study's result. All records still pass the same
# subject, submission-date and deduplication checks as the other series.
REVIEWED_PROGRAM_STUDIES = {
    "2406.09913": "OpenECAD",
    "2408.01437": "Img2CAD (VLM-assisted conditional factorization)",
    "2410.13882": "Articulate-Anything",
    "2412.13810": "CAD-Assistant",
    "2412.19663": "CAD-GPT",
    "2504.01786": "BlenderGym",
    "2505.14646": "CAD-Coder (image-to-CAD evaluation)",
    "2505.24838": "VideoCAD",
    "2506.23329": "IR3D-Bench",
    "2512.01629": "SPARK",
    "2512.06328": "ReCAD",
    "2601.11109": "Vision-as-Inverse-Graphics Agent",
    "2604.24479": "Zero-to-CAD",
    "2605.10873": "CADBench",
    "2605.18451": "Code-as-Room",
    "2606.01057": "3DCodeBench",
    "2606.02580": "Thinking in Blender",
    "2606.10478": "3D-CoS",
    "2608.05539": "OmniMech",
    "2608.24212": "NeoWorld-Pro",
    "2609.06535": "3DHarnessBench",
    "2609.26793": "HARMONY",
    "2609.36380": "LEGO-Anything",
    "2610.03715": "4DCodeBench",
    "2610.11215": "GATOR",
    "2610.23986": "BlenderWorld",
    "2610.28585": "SceneRig",
    "2610.37046": "Learning to Code the World",
    "2611.02659": "Parametric CAD Bench v3",
    "2611.09017": "Frontier3DBench",
    "2611.24565": "LightHarness",
    "2611.40692": "SceneWright",
}
# Each additional study names the part of the reconstructed model that
# the agent actually chooses, writes or revises from reference observations.
REVIEWED_PROGRAM_STUDIES.update({
    "2312.00093": "GraphDreamer: GPT-4V extracts the source image's scene graph and relative layout",
    "2404.04242": "NeRF2Physics: GPT-4V estimates physical properties at observed points",
    "2410.07408": "ACDC: posed digital cousins selected from an observed room",
    "2410.15536": "GRS: simulated assets matched to RGB-D observations",
    "2411.12789": "PhysSplat: image-conditioned physical parameters for splats",
    "2411.16027": "Dashcam videos to driving simulations: footage to SCENIC scripts",
    "2411.19492": "Diorama: image-conditioned 3D support hierarchy",
    "2412.11258": "GaussianProperty: GPT-4V attributes materials to observed 3D splats",
    "2605.30338": "REST3D: image-conditioned gravity support tree",
    "2606.08402": "SceneConductor: planner revises the scene against the reference",
    "2606.28276": "SimFoundry: agent infers articulation in video-derived simulator twins",
    "2606.30608": "UnfoldArt: generalist agents infer joints from a still image",
    "2607.19190": "Agentic Real2Sim: agents assemble observed interactions into physics twins",
    "2608.30821": "Lucida: VLM places instances against video evidence",
    "2609.07362": "BlueprintAgent: structural simulation frames from scanned blueprints",
    "2609.24563": "ARSTAG: task-scoped scenes from reference photographs",
    "2609.36024": "CoDimRecon: agent-authored deformable geometry and simulation parameters",
    "2609.37089": "Real2Gym: coding agent builds simulator scenes from demonstrations",
    "2610.01863": "LiteReality-Agent: iterative room programs from captured RGB-D",
    "2610.10479": "Agentic RSR: workspace video to a visually verified MuJoCo scene",
    "2610.11322": "USDCraft: pretrained LLM revises articulated assets from partial geometry",
    "2610.18835": "RoboSimStudio: coding agents refine physics from observed behavior",
    "2610.21498": "GRASE: video-grounded asset placement and correction",
    "2610.31834": "WorldMirror: coding agent reconstructs robot demonstrations",
    "2610.34745": "SceneAgent: agent-assisted construction of interactive digital twins",
    "2611.00097": "Pano2BIM: approximate IFC model from a panorama and floor plan",
    "2611.16632": "Reins: the agent identifies observed object poses and hints for a MuJoCo scene (appendix C)",
    "2611.19196": "Ego2Sim2Humanoid: agents recover assets from egocentric recordings",
    "2611.31098": "Real2Worlds2Real: agents revise the observed scene and physics",
    "2611.33705": "Lab2Sim: equipment geometry and articulation from operation videos",
    "2611.34849": "Real2SimLab: executable reconstruction experiments on recorded videos",
    "2611.36418": "RoboExpand: video-conditioned construction of simulatable scenes",
    "2611.40749": "Code2RSI: observation-guided scene program revision",
    "2611.41251": "CoAgent3D: agents repair observed object geometry",
    "2611.41540": "RealMobility-117K: coding agents reconstruct articulation from reference images",
    "2612.00957": "RoboSimReady: agent-generated scene and object assets tested in simulators",
    "2612.01946": "ARGO: scene geometry and biomaterial physics from orchard videos",
    "2612.06124": "PlanSimArt: the evaluation runs the released Articulate-Anything pipeline",
    "2612.07444": "Building New York City with Agents: programs grounded in city imagery",
})
VISUAL_INPUT = (
    r"\b(?:(?:input|reference|single|monocular|source|real|rgb|multi ?view|target|raster) "
    r"(?:(?:rgb|view|reference|world|target|raster) )?(?:images?|videos?|views?|renders?|photographs?)|"
    r"(?:images?|videos?) to (?:3d|code|cad)|from (?:a |an )?(?:image|video|photo(?:graph)?)s?|"
    r"(?:orthographic|engineering|cad) drawings?|(?:rgb d|lidar|3d|laser) scans?|"
    r"(?:captured|recorded|observed|egocentric) (?:scenes?|videos?|demonstrations?|interactions?))\b"
)
GENERALIST_MODEL = (
    r"\b(?:gpt ?[4-9](?:\.[0-9]+)?[ov]?(?: (?:astra|sol|terra|mini))?|"
    r"claude(?: (?:code|opus|sonnet|haiku))?(?: [0-9]+(?:\.[0-9]+)?)?|"
    r"gemini(?: [0-9]+(?:\.[0-9]+)?)?(?: (?:pro|flash))?|"
    r"(?:vision language|multimodal coding|pretrained vision language) agents?|(?:general purpose|off the shelf|frontier) (?:multimodal (?:large )?language models?|"
    r"vision language models?|vlms?|mllms?|multimodal coding agents?))\b"
)
# Bind the generalist to the action. Merely using GPT to score a dedicated
# geometry model, or training a geometry head on VLM features, is insufficient.
AUTHOR_ACTION = (
    r" (?:(?:directly|iteratively|then|to|that|which|can|is prompted to) ){0,3}"
    r"(?:generat(?:e|es)|writ(?:e|es)|produc(?:e|es)|synthesi[sz](?:e|es)|"
    r"predicts?|reconstructs?|authors?|edits?|assembles?|refines?|chooses?|selects?|estimates?|infers?) "
)
GEOMETRY_OUTPUT = (
    r"(?:an? |the )?(?:(?:executable|editable|parametric|metric|3d|python) ){0,3}"
    r"(?:(?:blender|cadquery|openscad|freecad|graphics|urdf|mjcf|cad|3d scene|scene) "
    r"(?:code|programs?|scripts?|commands?|layouts?)|(?:articulated|simulatable|simulation ready) "
    r"(?:scenes?|objects?|assets?|twins?)|(?:scene|joint) (?:layouts?|kinematics|parameters?)|"
    r"(?:poses?|orientations?) of (?:3d|cad) assets?|(?:3d|cad) assets? (?:to match|for placement)|"
    r"(?:object|material) (?:masses|friction coefficients|stiffness|physical parameters)|"
    r"(?:mass|friction|stiffness|inertia|density)(?:(?:,? and |, )(?:mass|friction|stiffness|inertia|density))+|"
    r"(?:3d|cad) (?:object )?assets? (?:to match|to reproduce|for|from))\b"
)
MODEL_WRITES_GEOMETRY = rf"{GENERALIST_MODEL}{AUTHOR_ACTION}{GEOMETRY_OUTPUT}"
PROGRAM_PATTERN = re.compile(
    rf"(?:{VISUAL_INPUT}[^.!?]{{0,180}}{MODEL_WRITES_GEOMETRY}|"
    rf"{MODEL_WRITES_GEOMETRY}[^.!?]{{0,100}}{VISUAL_INPUT})"
)


# The task describes transfer from a measured scene into simulation. The
# representation describes what is recovered: an executable or physical asset.
REAL_TO_SIM = re.compile(r"\b(?:real ?(?:to|2) ?sim(?:ulation)?(?:2real)?|real to simulated)\b")
SIM_ASSET = re.compile(
    r"\b(?:sim(?:ulation|ulator)? ready|simulatable|simulator compatible|simulation compatible|"
    r"urdfs?|mjcf|(?:physical|physics based|articulated|interactive|simulation) digital twins?|"
    r"(?:executable|simulated|interactive|physical) (?:simulation assets?|articulated (?:assets?|models?))|"
    r"(?:physics|robotics?) simulator assets?|collision geometr(?:y|ies)|articulated urdfs?)\b"
)
OBSERVATION = re.compile(
    r"\b(?:images?|videos?|photographs?|footage|rgb ?d?|lidar|point ?clouds?|visual observations?|"
    r"real (?:world )?(?:observations?|recordings?|demonstrations?|interactions?|trajectories?)|"
    r"(?:laser|3d|room|object) scans?|motion capture|scanned (?:blueprints?|drawings?))\b"
)
SCENE_INFERENCE = re.compile(
    r"\b(?:(?:3d|4d|scene|object|asset|geometry|surface|environment|mesh|articulat\w*) (?:\w+ ){0,1}reconstruct\w*|"
    r"reconstruct\w* (?:\w+ ){0,4}(?:3d|4d|scenes?|assets?|objects?|environment|geometry|shapes?|meshes|physical)|recover(?:s|ed|ing)? (?:\w+ ){0,3}(?:geometry|shapes?|articulation|"
    r"parameters?|materials?|layouts?|scenes?|poses?)|(?:physics|physical|material|dynamics?) "
    r"(?:identification|calibration|parameter estimation)|(?:estimat\w*|identif\w*|infer\w*|"
    r"calibrat\w*) (?:\w+ ){0,3}(?:physical|material|inertial|joint) (?:properties|parameters)|"
    r"(?:generat\w*|build\w*|construct\w*|assembl\w*|creat\w*|extract\w*|predict\w*|optimi[sz]\w*) "
    r"(?:\w+ ){0,5}(?:3d assets?|digital twins?|digital cousins?|simulatable|simulation ready|"
    r"articulated (?:assets?|models?)|scene layouts?|simulation (?:scenes?|environments?|assets?))|"
    r"(?:simulatable|simulation ready|digital twins?|3d assets?) (?:\w+ ){0,3}from)\b"
)
REAL_MEASUREMENTS = re.compile(
    r"\b(?:real (?:world )?(?:scenes?|systems?|objects?|images?|videos?|measurements?|observations?|data|"
    r"environments?|recordings?|interactions?|demonstrations?|experiments?)|real world|in the wild|"
    r"captured|recorded|scanned|photographs?|rgb ?d|lidar|physical (?:experiments?|measurements?))\b"
)
PHYSICS_OUTPUT = re.compile(
    r"\b(?:physics (?:simulat\w*|engines?)|(?:physical|dynamic|kinematic|articulated) "
    r"(?:simulation|properties|parameters|interactions)|articulation|collision (?:meshes|geometry)|"
    r"joint (?:axes|limits|parameters)|material properties|mass and friction|mujoco|isaac sim|"
    r"finite element (?:analysis|simulation|models?)|digital cousins?)\b"
)
# Labels such as Real2Sim also occur in image-style transfer and policy
# adaptation. Require observations and scene inference for text-only matches.
# Source-linked papers below resolve missing role/format descriptions in
# metadata. Keep the task and the produced representation independently coded.
# Full-record checks for the real-to-sim task and/or the simulation asset output.
# An explicit pair means this paper reconstructs a real referent and delivers
# a simulator model. A drawing can yield a simulation asset without measuring
# an actual built object, hence the representation-only BlueprintAgent entry.
TASK_AND_MODEL = ("real-to-sim", "simulation-model")
REVIEWED_SIMULATION = {
    "1812.08849": TASK_AND_MODEL,  # Drone images to meshes for tree mechanics.
    "2011.00800": TASK_AND_MODEL,  # Observed tissue to a registered dynamics mesh.
    "2011.06813": TASK_AND_MODEL,  # Real2Sim: human and object states from human demonstrations.
    "2112.05068": TASK_AND_MODEL,  # Deformable-object parameters fitted to observations.
    "2204.03139": TASK_AND_MODEL,  # DiffCloud.
    "2212.04819": TASK_AND_MODEL,  # Phone2Proc: room capture to simulator layouts.
    "2303.05512": TASK_AND_MODEL,  # PAC-NeRF: four-camera recording of a physical ball.
    "2310.18308": TASK_AND_MODEL,  # Gen2Sim lifts real object images to URDF assets with collision geometry.
    "2403.18816": TASK_AND_MODEL,  # Garment3DGen reconstructs a drapable garment from a reference photo.
    "2404.04242": TASK_AND_MODEL,  # NeRF2Physics fits real objects and simulates their collisions.
    "2404.05953": ("real-to-sim",),  # Field tree scans supply CAD counterparts for simulated point-cloud sampling.
    "2405.11656": TASK_AND_MODEL,  # URDFormer: real images to kinematic simulator assets.
    "2406.08474": TASK_AND_MODEL,  # Real2Code, with learned articulation inference.
    "2409.02920": TASK_AND_MODEL,  # RoboTwin: scanned scene assets before policy generation.
    "2409.08189": TASK_AND_MODEL,  # Gaussian Garments, including reconstructed garment mechanics.
    "2410.07408": TASK_AND_MODEL,  # ACDC instantiates digital cousins of the source room.
    "2410.13882": TASK_AND_MODEL,  # Articulate-Anything.
    "2410.15536": TASK_AND_MODEL,  # GRS.
    "2411.12789": TASK_AND_MODEL,  # PhysSplat, initially titled Sim Anything.
    "2411.16027": TASK_AND_MODEL,  # Observed driving events to executable SCENIC.
    "2412.11258": TASK_AND_MODEL,  # GaussianProperty.
    "2501.06693": TASK_AND_MODEL,  # Vid2Sim: urban observation to navigation simulation.
    "2506.06440": TASK_AND_MODEL,  # Vid2Sim, appearance and physical estimation.
    "2510.05560": TASK_AND_MODEL,  # HoloScene models physical and articulated room objects from video.
    "2512.01629": TASK_AND_MODEL,  # SPARK.
    "2603.14010": TASK_AND_MODEL,  # URDF-Anything+.
    "2604.18468": ("real-to-sim",),  # Driving logs to assets for sensor simulation; no physical response required.
    "2604.19257": ("real-to-sim",),  # Recovered vehicles have observed scale and pose for driving scenes.
    "2605.30338": TASK_AND_MODEL,  # REST3D.
    "2606.28276": TASK_AND_MODEL,  # SimFoundry.
    "2607.19190": TASK_AND_MODEL,  # Agentic Real2Sim.
    "2608.21416": TASK_AND_MODEL,  # Clinic photographs to grounded devices with collision proxies.
    "2608.24212": TASK_AND_MODEL,  # NeoWorld-Pro.
    "2609.07362": ("simulation-model",),  # BlueprintAgent, reference structural drawings.
    "2609.23425": TASK_AND_MODEL,  # Recorded classroom to an executable airflow simulation domain.
    "2609.24563": TASK_AND_MODEL,  # ARSTAG.
    "2609.31715": TASK_AND_MODEL,  # Fysiverse reconstructs contacts before a separate agent runs the task.
    "2609.36024": TASK_AND_MODEL,  # CoDimRecon.
    "2609.37089": TASK_AND_MODEL,  # Real2Gym.
    "2610.01863": TASK_AND_MODEL,  # LiteReality-Agent.
    "2610.03715": TASK_AND_MODEL,  # 4DCodeBench includes executable physics from real clips.
    "2610.10479": TASK_AND_MODEL,  # Agentic RSR.
    "2610.11322": ("simulation-model",),  # USDCraft, partial shape evidence to articulated assets.
    "2610.18835": TASK_AND_MODEL,  # RoboSimStudio.
    "2610.21498": TASK_AND_MODEL,  # GRASE.
    "2610.28585": TASK_AND_MODEL,  # SceneRig.
    "2610.31834": TASK_AND_MODEL,  # WorldMirror.
    "2610.34745": TASK_AND_MODEL,  # SceneAgent.
    "2611.16632": TASK_AND_MODEL,  # Reins rebuilds the observed objects as a jointed MuJoCo scene.
    "2611.19196": TASK_AND_MODEL,  # Ego2Sim2Humanoid.
    "2611.31098": TASK_AND_MODEL,  # Real2Worlds2Real.
    "2611.33705": TASK_AND_MODEL,  # Lab2Sim.
    "2611.34849": TASK_AND_MODEL,  # Real2SimLab evaluation from video.
    "2611.36418": TASK_AND_MODEL,  # RoboExpand.
    "2611.40749": TASK_AND_MODEL,  # Code2RSI, real-to-sim evaluation.
    "2611.41540": TASK_AND_MODEL,  # RealMobility-117K benchmark on real-reference images.
    "2612.00957": TASK_AND_MODEL,  # RoboSimReady.
    "2612.01946": TASK_AND_MODEL,  # ARGO.
    "2612.06124": TASK_AND_MODEL,  # PlanSimArt demonstrates articulated assets from real photographs.
}
GEOMETRIC_SCENE = re.compile(
    r"\b(?:3d|4d|geometry|geometries|meshes|scenes?|articulated|kinematic|deformable|"
    r"rigid bod(?:y|ies)|kinematics|spatial layout|collision geometry|volumetric|3 ?d models?)\b"
)
TEXT_GENERATION = re.compile(r"\b(?:from (?:a |the )?(?:natural language|text(?:ual)?) (?:prompts?|descriptions?)|"
                             r"from text\b|text (?:conditioned|driven|to 3d))")
REFERENCE_RECONSTRUCTION = re.compile(r"\b(?:from|given|using) (?:\w+ ){0,4}(?:images?|videos?|photos?|"
                                      r"observations?|scans?|captures?|real world measurements?)\b")
# Negative matches checked against their methods. A simulation used only for
# training or testing, or a downstream prospect, does not establish this role.
REVIEWED_NON_SIMULATION = {
    "2106.11559": "Circuit diagram transcription produces a circuit netlist",
    "2309.10409": "SightGAN transforms tactile difference images",
    "2403.16092": "Sensor-rendering domain-gap evaluation using recorded camera paths",
    "2405.12420": "GarmentDreamer generates the target garment from a text prompt",
    "2512.17907": "Dexterous World Model generates video conditioned on an existing scene",
    "2601.22046": "PLANING lists simulation readiness as a downstream application",
    "2604.19092": "RoboWM-Bench evaluates videos generated by world models",
    "2609.36520": "The learned safety filter operates inside an existing simulated world",
    "2610.05024": "LightVLN evaluates navigation in a reconstructed campus",
    "2611.18298": "The VLM authors objective programs for control",
    "2611.36896": "PlantWeaver generates species-level assets from text and botanical reference collections",
}
SIM_CONDITIONS = (OBSERVATION, SCENE_INFERENCE, REAL_MEASUREMENTS, PHYSICS_OUTPUT,
                  GEOMETRIC_SCENE, TEXT_GENERATION, REFERENCE_RECONSTRUCTION)


def simulation_matches(identifier, value):
    if identifier in REVIEWED_NON_SIMULATION:
        return False, False
    if identifier in REVIEWED_SIMULATION:
        roles = REVIEWED_SIMULATION[identifier]
        return "real-to-sim" in roles, "simulation-model" in roles
    named_task = REAL_TO_SIM.search(value) is not None
    asset = SIM_ASSET.search(value) is not None
    task = model = False
    if (named_task or asset) and GEOMETRIC_SCENE.search(value) and OBSERVATION.search(value) and SCENE_INFERENCE.search(value):
        if TEXT_GENERATION.search(value) and not REFERENCE_RECONSTRUCTION.search(value):
            return False, False
        physical = PHYSICS_OUTPUT.search(value) is not None
        task = named_task or (asset and physical and REAL_MEASUREMENTS.search(value) is not None)
        model = asset or (named_task and physical)
    return task, model


def make_term(identifier, name, short, family, description, aliases, pattern):
    return (
        dict(id=identifier, name=name, short=short, description=description,
             family=family, aliases=aliases),
        re.compile(pattern),
    )


TERMS = (
    make_term("photogrammetry", "Photogrammetry", "Photogrammetry", "capture",
              "Geometric measurements and reconstruction from photographs.",
              ["photogrammetry", "photogrammetric"],
              r"\bphotogrammetr\w*\b"),
    make_term("shading", "Shape from Shading", "Shape from shading", "geometry",
              "Surface shape inferred from image brightness under assumptions about lighting and reflectance.",
              ["shape from shading", "shape-from-shading"],
              r"\bshape from shading\b"),
    make_term("sfm", "Structure from Motion", "SfM", "capture",
              "Camera motion and sparse geometry inferred from overlapping images.",
              ["SfM", "structure from motion"],
              r"\b(?:sfm|structure from motion)\b"),
    make_term("mvs", "Multi-View Stereo", "MVS", "capture",
              "Dense geometry estimated by matching multiple views.",
              ["MVS", "multi-view stereo", "multiview stereo"],
              r"\b(?:mvs|multi ?view stereo)\b"),
    make_term("slam", "Simultaneous Localization and Mapping", "SLAM", "capture",
              "Joint estimation of sensor trajectory and a scene map.",
              ["SLAM", "simultaneous localization/localisation and mapping"],
              r"\b(?:slam|simultaneous locali[sz]ation (?:and|&) mapping)\b"),
    make_term("depth", "Depth Estimation and Observations", "Depth", "capture",
              "Explicit references to depth estimation, measurements, maps, or supervision.",
              ["depth estimation", "depth maps", "monocular depth", "depth supervision", "RGB-D"],
              r"\b(?:rgb ?d|(?:monocular|stereo|inverse|scene|dense|sparse|metric) depth|"
              r"depth (?:estimat\w*|predict\w*|recover\w*|complet\w*|fusion|maps?|images?|"
              r"sensors?|measurements?|priors?|supervision))\b"),
    make_term("pointcloud", "Point Clouds", "Point clouds", "geometry",
              "Collections of sampled 3D points used as geometry or reconstruction inputs.",
              ["point cloud", "point-cloud", "pointcloud"],
              r"\bpoint ?clouds?\b"),
    make_term("mesh", "Meshes and Meshing", "Meshes", "geometry",
              "Explicit surface connectivity or conversion into a mesh.",
              ["mesh", "meshes", "meshing"],
              r"\bmesh(?:es|ing)?\b"),
    make_term("tsdf", "Truncated Signed Distance Fields", "TSDF", "geometry",
              "Signed distance fields restricted to a narrow band, commonly used for fusion.",
              ["TSDF", "truncated signed distance function/field/volume"],
              r"\b(?:tsdfs?|truncated signed distance (?:functions?|fields?|volumes?|transforms?))\b"),
    make_term("sdf", "Signed Distance Fields", "SDF", "geometry",
              "Fields that encode distance and the side of a surface. Explicit TSDF expansions are counted separately.",
              ["SDF", "signed distance function", "signed distance field"],
              r"\b(?:sdfs?|(?<!truncated )signed distance (?:functions?|fields?))\b"),
    make_term("sceneflow", "Scene Flow", "Scene flow", "motion",
              "Three-dimensional motion of scene points across observations.",
              ["scene flow", "scene-flow"],
              r"\bscene flow\b"),
    make_term("dynamic", "Dynamic Scene Reconstruction", "Dynamic scenes", "motion",
              "Dynamic scene descriptions and explicit non-rigid or deformable reconstruction terms.",
              ["dynamic scene", "dynamic 3D", "dynamic reconstruction", "deformable reconstruction"],
              r"\b(?:dynamic (?:scenes?|3 ?d|4 ?d|reconstruction|geometry|objects?|surfaces?|"
              r"radiance fields?|gaussians?)|(?:non ?rigid|deformable) (?:scenes?|3 ?d|"
              r"reconstruction|motion|geometry|objects?|surfaces?))\b"),
    make_term("nerf", "Neural Radiance Fields", "NeRF", "rendering",
              "NeRF by name or the expanded phrase neural radiance field.",
              ["NeRF", "NeRFs", "neural radiance field"],
              r"\b(?:nerfs?|neural radiance fields?)\b"),
    make_term("3dgs", "3D Gaussian Splatting", "3DGS", "rendering",
              "Explicit 3D Gaussian splatting names and acronyms, including papers that compare against 3DGS.",
              ["3DGS", "3D-GS", "3D Gaussian splatting", "3D Gaussian splats"],
              r"\b3 ?d(?: ?gs| gaussians? splat(?:s|ting)?)\b"),
    make_term("4dgs", "4D Gaussian Splatting", "4DGS", "motion",
              "Explicit 4D Gaussian names and acronyms. Generic dynamic Gaussian terms alone do not qualify.",
              ["4DGS", "4D-GS", "4D Gaussian splatting", "4D Gaussian splats"],
              r"\b4 ?d(?: ?gs| gaussians? splat(?:s|ting)?)\b"),
    make_term("voxel", "Voxels and Voxel Grids", "Voxels", "geometry",
              "Volumetric cells mentioned in geometry, modeling, or rendering.",
              ["voxel", "voxels", "voxel grid", "voxelization"],
              r"\b(?:voxels?|voxeli[sz]\w*)\b"),
    make_term("mllm-reconstruction", "Agentic Inverse Graphics", "Agentic inverse graphics",
              "reconstruction", "A general-purpose multimodal language model turns an image or video into an editable "
              "3D scene through graphics tools, asset placement, scene programs or inferred physical structure.",
              ["agentic inverse graphics", "agentic inverse rendering", "VLM code synthesis", "image-to-CAD",
               "Thinking in Blender", "LEGO-Anything", "IR3D-Bench", "4DCodeBench"], PROGRAM_PATTERN),
    make_term("real-to-sim", "Real-to-Sim Reconstruction", "Real-to-sim", "reconstruction",
              "Inferring or fitting a simulator of a particular observed real-world scene, object or interaction.",
              ["real-to-sim", "Real2Sim", "real-to-sim-to-real"], REAL_TO_SIM),
    make_term("simulation-model", "Simulation-Ready Scene and Object Models", "Simulation models", "simulation",
              "Reconstructed scene or object assets with geometry and physical or kinematic structure for simulation.",
              ["simulation-ready asset", "simulatable model", "URDF", "MJCF", "interactive digital twin"], SIM_ASSET),
)


def monday(day: date) -> date:
    return day - timedelta(days=day.weekday())


def weeks(first: date, end: date):
    while first < end:
        yield first
        first += WEEK


def normalized_text(title: str, abstract: str) -> str:
    value = unicodedata.normalize("NFKC", f"{title}\n{abstract}").casefold()
    return " ".join(value.translate(DASHES).split())


def normalized_id(value: str) -> str:
    path = urlparse(value).path
    return BASE_ID.sub("", path.removeprefix("/abs/"))


def atom_text(entry, tag: str) -> str:
    return entry.findtext(f"a:{tag}", default="", namespaces=ATOM_NAMESPACES)


def download_atom(url: str) -> bytes:
    for attempt in range(4):
        try:
            request = Request(url, headers={"User-Agent": "reconstruction-atlas/1.0 (weekly metadata aggregation)"})
            with urlopen(request, timeout=TIMEOUT) as response:
                return response.read()
        except HTTPError as exc:
            if attempt == 3 or exc.code not in (429, 500, 502, 503, 504):
                raise
            retry_after = exc.headers.get("Retry-After", "")
            time.sleep(max(ATOM_DELAY * (attempt + 1), int(retry_after) if retry_after.isdigit() else 0))
        except (TimeoutError, URLError):
            if attempt == 3:
                raise
            time.sleep(ATOM_DELAY * (attempt + 1))
    raise AssertionError("unreachable")


def atom_week(cache: Path, start: date):
    category_query = " OR ".join(f"cat:{category}" for category in CATEGORIES)
    last_day = start + timedelta(days=6)
    time_range = f"[{start:%Y%m%d}0000 TO {last_day:%Y%m%d}2359]"
    query = f"({category_query}) AND submittedDate:{time_range}"
    start_index = 0
    results = []
    artifact_hashes = []
    total = None
    while total is None or start_index < total:
        url = ATOM_API + "?" + urlencode(dict(search_query=query, start=start_index,
                                                max_results=ATOM_BATCH, sortBy="submittedDate",
                                                sortOrder="ascending"))
        file = cache / f"{start.isoformat()}-{start_index:05d}.xml"
        if file.is_file():
            xml = file.read_bytes()
        else:
            print(f"arXiv Atom {start}: results from {start_index}", file=sys.stderr, flush=True)
            xml = download_atom(url)
            time.sleep(ATOM_DELAY)

        root = ElementTree.fromstring(xml)
        current_total = int(root.findtext("os:totalResults", namespaces=ATOM_NAMESPACES))
        entries = root.findall("a:entry", namespaces=ATOM_NAMESPACES)
        if total is not None and total != current_total:
            raise ValueError(f"Atom total changed while paginating {start}: {total} to {current_total}")
        total = current_total
        expected = min(total - start_index, ATOM_BATCH)
        if expected != len(entries):
            raise ValueError(f"Atom returned {len(entries)} of {expected} expected entries for {start}")
        for entry in entries:
            identifier = atom_text(entry, "id")
            published = datetime.fromisoformat(atom_text(entry, "published")).astimezone(timezone.utc)
            if not start <= published.date() <= last_day or not identifier:
                raise ValueError(f"Out-of-range or missing Atom entry for {start}: {identifier}")
            category_ids = {item.get("term") for item in entry.findall("a:category", ATOM_NAMESPACES)}
            if not category_ids.intersection(CATEGORIES):
                raise ValueError(f"Atom entry does not match requested categories: {identifier}")
            results.append((normalized_id(identifier), published.date(),
                            atom_text(entry, "title"), atom_text(entry, "summary")))
        if not file.is_file():
            file.write_bytes(xml)
        artifact_hashes.append(sha256(xml).hexdigest())
        start_index += len(entries)

    if len({entry[0] for entry in results}) != total:
        raise ValueError(f"Atom results for {start} contain duplicate base arXiv IDs")
    return results, artifact_hashes


def atom_rows(cache: Path, first: date, end: date):
    cache.mkdir(parents=True, exist_ok=True)
    for start in weeks(first, end):
        result, hashes = atom_week(cache, start)
        print(f"arXiv Atom {start}: {len(result)} unique records", file=sys.stderr, flush=True)
        yield start, result, hashes


def atom_version_one(cache: Path, identifier: str, published: date):
    cache.mkdir(parents=True, exist_ok=True)
    file = cache / f"v1-{identifier.replace('/', '_')}.xml"
    version_id = f"{identifier}v1"
    url = ATOM_API + "?" + urlencode({"id_list": version_id})
    if file.is_file():
        xml = file.read_bytes()
    else:
        print(f"arXiv version audit: {version_id}", file=sys.stderr, flush=True)
        xml = download_atom(url)
        time.sleep(ATOM_DELAY)

    root = ElementTree.fromstring(xml)
    entries = root.findall("a:entry", ATOM_NAMESPACES)
    if len(entries) != 1 or urlparse(atom_text(entries[0], "id")).path != f"/abs/{version_id}":
        raise ValueError(f"Atom did not return the requested original version of {identifier}")
    entry = entries[0]
    first_date = datetime.fromisoformat(atom_text(entry, "published")).astimezone(timezone.utc).date()
    if first_date != published:
        raise ValueError(f"Original version date disagrees with snapshot for {identifier}")
    if not file.is_file():
        file.write_bytes(xml)
    return normalized_text(atom_text(entry, "title"), atom_text(entry, "summary")), sha256(xml).hexdigest()


def audit_early_hits(identifier: str, published: date, bitset: int, cache: Path):
    suspects = [(index, term["id"], pattern) for index, (term, pattern) in enumerate(TERMS)
                if bitset & (1 << index) and term["id"] in EARLY_VERSION_REFERENCES
                and published < EARLY_VERSION_REFERENCES[term["id"]][0]]
    if not suspects:
        return bitset, []

    version_text, digest = atom_version_one(cache, identifier, published)
    checked = []
    for index, term, pattern in suspects:
        retained = pattern.search(version_text) is not None
        if not retained:
            bitset &= ~(1 << index)
        checked.append(dict(
            date=published.isoformat(), term=term, retained=retained,
            arxiv=f"https://arxiv.org/abs/{identifier}v1", sha256=digest,
        ))
    return bitset, checked


def snapshot_rows(directory: Path):
    import pyarrow.compute as pc
    import pyarrow.parquet as pq

    files = sorted(directory.glob("train-*-of-00011.parquet"))
    if len(files) != SNAPSHOT_SHARDS:
        raise ValueError(f"Expected {SNAPSHOT_SHARDS} snapshot shards in {directory}, got {len(files)}")

    total = 0
    regex = r"(?:^|\s)(?:" + "|".join(map(re.escape, CATEGORIES)) + r")(?:\s|$)"
    for path in files:
        parquet = pq.ParquetFile(path)
        total += parquet.metadata.num_rows
        print(f"Reading snapshot shard {path.name}: {parquet.metadata.num_rows:,} records",
              file=sys.stderr, flush=True)

        for batch in parquet.iter_batches(columns=["id", "title", "abstract", "categories", "versions"]):
            categories = batch.column(batch.schema.get_field_index("categories"))
            matching = batch.filter(pc.match_substring_regex(categories, regex))
            for row in matching.to_pylist():
                identifier = normalized_id(row["id"])
                versions = row.get("versions", [])
                v1 = next((item["created"] for item in versions if item["version"] == "v1"), None)
                if not identifier or not v1:
                    raise ValueError(f"Missing id or version-one date in snapshot: {row['id']}")
                published = parsedate_to_datetime(v1).astimezone(timezone.utc).date()
                yield identifier, published, row["title"] or "", row["abstract"] or ""

    if total != SNAPSHOT_ROWS:
        raise ValueError(f"Snapshot has {total:,} rows, expected {SNAPSHOT_ROWS:,}")


def rule_fingerprint() -> str:
    rules = [list(CATEGORIES), CONTEXT.pattern, sorted(REVIEWED_PROGRAM_STUDIES),
             sorted(REVIEWED_SIMULATION.items()), sorted(REVIEWED_NON_SIMULATION), [p.pattern for p in SIM_CONDITIONS],
             [[term["id"], pattern.pattern] for term, pattern in TERMS]]
    return sha256(json.dumps(rules, separators=(",", ":")).encode()).hexdigest()


def assess_row(row):
    identifier, published, title, abstract = row
    value = normalized_text(title, abstract)
    program_match = identifier in REVIEWED_PROGRAM_STUDIES or PROGRAM_PATTERN.search(value)
    task_match, model_match = simulation_matches(identifier, value)
    if not (program_match or task_match or model_match or CONTEXT.search(value)):
        return None
    bitset = 0
    qualified = {PROGRAM_PATTERN: program_match, REAL_TO_SIM: task_match, SIM_ASSET: model_match}
    for index, (_, pattern) in enumerate(TERMS):
        match = qualified[pattern] if pattern in qualified else pattern.search(value)
        if match:
            bitset |= 1 << index
    return identifier, published, bitset


def build(snapshot_dir: Path, atom_cache: Path, atom_start: date, as_of: date):
    end = monday(as_of)
    if atom_start >= end or atom_start != monday(atom_start):
        raise ValueError("--atom-start must be a UTC Monday before the current UTC week")

    records = {}
    snapshot_candidates = 0
    snapshot_latest = date.min
    snapshot_overlap = Counter()
    early_version_checks = []
    for row in snapshot_rows(snapshot_dir):
        snapshot_candidates += 1
        snapshot_latest = max(snapshot_latest, row[1])
        assessed = assess_row(row)
        if assessed is None:
            continue
        identifier, published, bitset = assessed
        if published >= atom_start:
            snapshot_overlap[monday(published)] += 1
        else:
            if identifier in records:
                raise ValueError(f"Duplicate base arXiv ID in snapshot: {identifier}")
            bitset, checked = audit_early_hits(identifier, published, bitset, atom_cache)
            early_version_checks.extend(checked)
            records[identifier] = (published, bitset)
    if snapshot_latest < atom_start:
        raise ValueError(f"Source gap between snapshot ending {snapshot_latest} and Atom starting {atom_start}")

    atom_source = []
    for start, api_rows, hashes in atom_rows(atom_cache, atom_start, end):
        context_n = 0
        for row in api_rows:
            assessed = assess_row(row)
            if assessed is None:
                continue
            identifier, published, bitset = assessed
            if identifier in records:
                raise ValueError(f"Duplicate base arXiv ID across inputs: {identifier}")
            records[identifier] = (published, bitset)
            context_n += 1
        atom_source.append(dict(date=start.isoformat(), subjectRecords=len(api_rows),
                                contextRecords=context_n, snapshotContextRecords=snapshot_overlap[start],
                                pageSha256=hashes))

    totals = Counter()
    per_term = defaultdict(lambda: [0] * len(TERMS))
    earliest_hits = [None] * len(TERMS)
    for identifier, (published, bitset) in records.items():
        week = monday(published)
        totals[week] += 1
        for index in range(len(TERMS)):
            if bitset & (1 << index):
                per_term[week][index] += 1
                hit = published, identifier
                if earliest_hits[index] is None or hit < earliest_hits[index]:
                    earliest_hits[index] = hit

    first = min(totals)
    term_rows = []
    for (term, _), first_hit in zip(TERMS, earliest_hits):
        term = dict(term)
        if first_hit is not None:
            published, identifier = first_hit
            term["firstObserved"] = {"date": published.isoformat(),
                                     "arxiv": f"https://arxiv.org/abs/{identifier}"}
        term_rows.append(term)
    time_series = [dict(date=day.isoformat(), n=totals[day], c=per_term[day])
                   for day in weeks(first, end)]

    return dict(
        terms=term_rows,
        weeks=time_series,
        source={
            "name": "arXiv metadata",
            "label": "Weekly arXiv reconstruction studies",
            "url": "https://info.arxiv.org/help/bulk_data.html",
            "description": "One record per arXiv paper, grouped by its first submission date in UTC. "
                           "Terms are matched against the title and abstract available at retrieval, "
                           "which can reflect later versions. Early NeRF, 3DGS, and 4DGS matches "
                           "are checked against their records' original text. Agentic and simulation-related series also "
                           "include reviewed studies demonstrating the relevant input, role and output.",
            "corpus": "Cross-listed or primary cs.CV, cs.GR, cs.RO, or eess.IV papers matched "
                      "by the reconstruction context rule or an observation-grounded agentic or simulation series.",
            "rulesSha256": rule_fingerprint(),
            "categories": list(CATEGORIES),
            "asOf": as_of.isoformat(),
            "unit": "documents per UTC week",
            "firstWeekStart": first.isoformat(),
            "lastWeekStart": (end - WEEK).isoformat(),
            "lastWeekEnd": (end - timedelta(days=1)).isoformat(),
            "paperCount": len(records),
            "earlyVersionAudit": {
                "references": {term: dict(date=day.isoformat(), paper=url)
                               for term, (day, url) in EARLY_VERSION_REFERENCES.items()},
                "checks": sorted(early_version_checks, key=lambda check: (check["date"], check["arxiv"], check["term"])),
            },
            "snapshot": {
                "source": "https://www.kaggle.com/datasets/Cornell-University/arxiv",
                "mirror": f"https://huggingface.co/datasets/{SNAPSHOT}/tree/{REVISION}",
                "revision": REVISION,
                "allRecords": SNAPSHOT_ROWS,
                "shards": SNAPSHOT_SHARDS,
                "categoryRecords": snapshot_candidates,
                "latestSubjectSubmissionDate": snapshot_latest.isoformat(),
                "before": atom_start.isoformat(),
            },
            "atom": {
                "api": ATOM_API,
                "documentation": "https://info.arxiv.org/help/api/user-manual.html",
                "from": atom_start.isoformat(),
                "through": (end - timedelta(days=1)).isoformat(),
                "requestLimit": ATOM_BATCH,
                "weeks": atom_source,
            },
        },
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--snapshot-dir", type=Path)
    parser.add_argument("--atom-cache", type=Path, required=True)
    parser.add_argument("--atom-start", type=date.fromisoformat, default=date(2026, 10, 19))
    parser.add_argument("--as-of", type=date.fromisoformat, default=datetime.now(timezone.utc).date())
    parser.add_argument("--output", type=Path, default=Path(__file__).with_name("weeks.json"))
    parser.add_argument("--fetch-atom-only", action="store_true")
    args = parser.parse_args()

    if args.fetch_atom_only:
        for _ in atom_rows(args.atom_cache, args.atom_start, monday(args.as_of)):
            pass
        return
    if args.snapshot_dir is None:
        parser.error("--snapshot-dir is required to build weeks.json")

    result = build(args.snapshot_dir, args.atom_cache, args.atom_start, args.as_of)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temporary = args.output.with_name(f".{args.output.name}.tmp")
    temporary.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n",
                         encoding="utf-8")
    temporary.replace(args.output)
    print(f"{result['source']['paperCount']:,} papers, {len(result['weeks']):,} weeks, "
          f"{len(result['terms'])} terms → {args.output}")


if __name__ == "__main__":
    main()
