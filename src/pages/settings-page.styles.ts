import { css } from "lit";
import { controlsStyles } from "./settings-page-controls.styles";
import { helpStyles } from "./settings-page-help.styles";
import { layoutStyles } from "./settings-page-layout.styles";
import { promptStyles } from "./settings-page-prompt.styles";
import { responsiveStyles } from "./settings-page-responsive.styles";
import { sourcesStyles } from "./settings-page-sources.styles";

// Order matters: the responsive rules override the ones before them.
export const settingsPageStyles = css`${layoutStyles}${controlsStyles}${promptStyles}${sourcesStyles}${helpStyles}${responsiveStyles}`;
