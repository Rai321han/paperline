import "katex/dist/katex.min.css";
import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/app.css";
import "./styles/markdown.css";
import "./styles/syntax.css";

import { PaperlineApp } from "./app";

const app = new PaperlineApp();
void app.start();
