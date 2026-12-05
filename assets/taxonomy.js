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
    photogrammetry: "#456f61", sfm: "#78a28b", mvs: "#adc4aa",
    shading: "#cba58b", "mllm-reconstruction": "#a57565",
    slam: "#718da8", dynamic: "#aabfc9",
    depth: "#779ba9", sceneflow: "#b4cbd2",
    pointcloud: "#ad895f", mesh: "#d2b797",
    voxel: "#c9bbcd", sdf: "#8e829d", tsdf: "#b09bb6",
    nerf: "#aac0a2", "3dgs": "#347364", "4dgs": "#79aa95",
  },
};
for (const [view, families] of Object.entries(atlasTaxonomy.families)) {
  atlasTaxonomy[view] = families.flatMap((family) => family.terms);
}
