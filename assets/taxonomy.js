// The two trend pages partition the observed vocabulary by the role of each term.
const atlasTaxonomy = {
  families: {
    methods: [
      { id: "fields", label: "Fields", terms: ["photogrammetry", "dynamic"] },
      { id: "tasks", label: "Tasks", terms: ["sfm", "mvs", "shading", "slam"] },
      { id: "approaches", label: "Method families", terms: ["mllm-reconstruction"] },
      { id: "depth-topic", label: "Cross-cutting topics", terms: ["depth"] },
    ],
    representations: [
      { id: "surfaces", label: "Points & surfaces", terms: ["pointcloud", "mesh"] },
      { id: "volumes", label: "Grids & distance fields", terms: ["voxel", "sdf", "tsdf"] },
      { id: "motion", label: "Motion fields", terms: ["sceneflow"] },
      { id: "rendering", label: "Radiance fields & splats", terms: ["nerf", "3dgs", "4dgs"] },
    ],
  },
  colors: {
    photogrammetry: "#415f50", sfm: "#789981", mvs: "#b9c49c",
    shading: "#d7a386", "mllm-reconstruction": "#9b655d",
    slam: "#62798e", dynamic: "#bfd1c7",
    depth: "#d3b990", sceneflow: "#aebfc8",
    pointcloud: "#b69770", mesh: "#dfc8a9",
    voxel: "#c8c0ca", sdf: "#7c7088", tsdf: "#b293a5",
    nerf: "#b8c3a2", "3dgs": "#437564", "4dgs": "#8caf9d",
  },
};
for (const [view, families] of Object.entries(atlasTaxonomy.families)) {
  atlasTaxonomy[view] = families.flatMap((family) => family.terms);
}
