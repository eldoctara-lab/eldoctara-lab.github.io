# Tech notes — things that bit us

1. **Borrowing mocap clips between Mixamo rigs.** Soldier.glb and Michelle.glb both use
   `mixamorig:` bone names, so clips transfer — but only the **rotation** tracks.
   Keep tracks ending in `.quaternion` and drop the `.position` tracks, otherwise the
   borrowed rig's root scale flings the character out of frame.
2. **Embedded lights in downloaded models.** Michelle.glb ships a light; adding it to the
   scene blows out the whole street. Strip every `isLight` node after load.
3. **Skinned meshes and frustum culling.** Set `frustumCulled = false` on the character's
   meshes, or a skinned model can vanish when its bind-pose bounds leave the frustum.
4. **Model facing.** Both models face -Z, the game's forward is +Z, so the model root gets
   `rotation.y = Math.PI`.
5. **Shadow map size on mobile.** 512 blew out the frame on a mobile-class renderer; 1024
   is the floor.
6. **GitHub web editor** chokes on files over ~90 KB (fill times out). Push with git instead.
7. **Compressed glTF.** The Kenney sedan uses EXT_meshopt_compression; GLTFLoader needs
   `loader.setMeshoptDecoder(MeshoptDecoder)` or it fails with "setMeshoptDecoder must be called".
