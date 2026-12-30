# Unreal battle

This folder will hold the Unreal project. Create it on the Mac, because it needs the Unreal editor.

## Milestone 0 on the Mac

1. Check free storage. Aim for about 200 GB.
2. Install Git LFS and run `git lfs install` before adding any Unreal files.
3. Choose one stable Unreal version, then an Xcode version that Epic lists as compatible with it. Record both in `docs/decisions/`.
4. Create the C++ project in this folder, starting from Epic's Lyra sample.
5. Turn off Nanite, Lumen and ray tracing for the Mac.
6. Connect one coding agent through Epic's Unreal MCP plugin. It is experimental, and Mac support is unconfirmed.
7. Have the agent change a level, run one automated test and package a Mac build.
8. Build the same version on a Windows PC and connect the two.

Stop and report if step 6 or 7 fails. That result could change the engine plan.
