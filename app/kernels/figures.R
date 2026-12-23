# How R's figures look: a style to start from, and a last pass over each ggplot for what depends on what was drawn.
# What the code sets itself is left as it is.
style <- list(bg = "white", fg = "black", fg2 = "gray30", line = "gray50", grid = "gray90", cycle = grDevices::palette())

# The font that comes with Lathe. Only cairo can draw with a font that isn't installed, and not on Windows.
font <- local({
  here <- file.path(dirname(sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)[1])), "fonts")
  if (.Platform$OS.type != "unix" || !capabilities("cairo") || !dir.exists(here)) return("")
  conf <- file.path(tempdir(), "fonts.conf")
  system_conf <- Filter(file.exists, c(Sys.getenv("FONTCONFIG_FILE"), "/opt/homebrew/etc/fonts/fonts.conf", "/usr/local/etc/fonts/fonts.conf", "/opt/X11/lib/X11/fontconfig/fonts.conf", "/etc/fonts/fonts.conf"))
  xml <- function(x) gsub("<", "&lt;", gsub("&", "&amp;", x, fixed = TRUE), fixed = TRUE)
  writeLines(enc2utf8(c('<?xml version="1.0"?>', '<!DOCTYPE fontconfig SYSTEM "fonts.dtd">', "<fontconfig>", sprintf("<dir>%s</dir>", xml(normalizePath(here))),
    if (length(system_conf)) sprintf("<include>%s</include>", xml(system_conf[1])) else "<dir>/System/Library/Fonts</dir><dir>/usr/share/fonts</dir>", '<cachedir prefix="xdg">fontconfig</cachedir>', "</fontconfig>")), conf, useBytes = TRUE)
  before <- Sys.getenv("FONTCONFIG_FILE", NA); Sys.setenv(FONTCONFIG_FILE = conf)
  test <- tempfile(fileext = ".png")
  works <- tryCatch({ grDevices::png(test, type = "cairo", family = "Schibsted Grotesk"); grDevices::dev.off(); TRUE }, error = function(e) FALSE, warning = function(w) FALSE)
  if (works) return("Schibsted Grotesk")
  if (is.na(before)) Sys.unsetenv("FONTCONFIG_FILE") else Sys.setenv(FONTCONFIG_FILE = before)
  ""
})
picture_device <- function(pattern) {
  if (nzchar(font)) grDevices::png(pattern, width = 1650, height = 1080, res = 216, bg = style$bg, type = "cairo", family = font)
  else grDevices::png(pattern, width = 1650, height = 1080, res = 216, bg = style$bg)
}
vector_device <- function(pattern) {
  before <- grDevices::dev.cur()
  if (capabilities("cairo")) try(suppressWarnings(grDevices::cairo_pdf(pattern, width = 1100 / 144, height = 760 / 144, onefile = FALSE, bg = style$bg, family = if (nzchar(font)) font else "sans")), silent = TRUE)
  if (identical(grDevices::dev.cur(), before)) grDevices::pdf(pattern, width = 1100 / 144, height = 760 / 144, onefile = FALSE, bg = style$bg, useDingbats = FALSE)
}

mix <- function(a, b, t) { m <- (1 - t) * grDevices::col2rgb(a) + t * as.vector(grDevices::col2rgb(b)); grDevices::rgb(m[1, ], m[2, ], m[3, ], maxColorValue = 255) }
# A light neutral, as code writes it for what is only there to compare with.
is_grey <- function(x) { m <- grDevices::col2rgb(x) / 255; (!is.null(style$muted) & x == style$muted) | apply(m, 2, max) - apply(m, 2, min) < .06 & colMeans(m) > .5 & colMeans(m) < .93 }
# The same grey in every theme: "grey75" would be the brightest thing on a dark page.
soften <- function(x) { if (is.character(x)) { k <- !is.na(x); k[k] <- is_grey(x[k]); x[k] <- style$muted }; x }
write_number <- function(unit) { force(unit); function(x) { if (!length(x)) return(character()); x[abs(x) < 1e-12] <- 0; out <- vapply(x, function(v) format(v, big.mark = ",", scientific = FALSE, digits = 6), ""); ifelse(is.na(x), NA, sub("-", "\u2212", paste0(out, unit), fixed = TRUE)) } }
steps <- function(l) pretty(l, 5)
whole_years <- function(l) { if (!length(l) || !all(is.finite(l))) return(NULL); b <- pretty(l, 5); unique(round(b)) }
# Black or white, whichever is read more easily on a colour.
ink_on <- function(x) { m <- grDevices::col2rgb(x) / 255; m <- ifelse(m <= .04045, m / 12.92, ((m + .055) / 1.055)^2.4); ifelse(colSums(m * c(.2126, .7152, .0722)) > .18, "#1a1a1a", "#ffffff") }

# In inches. Measured on a device of its own: measuring on the one in use would start a page there.
title_width <- function(x) {
  now <- grDevices::dev.cur(); picture_device(tempfile(fileext = ".png")); own <- grDevices::dev.cur()
  on.exit({ grDevices::dev.off(own); if (now > 1) grDevices::dev.set(now) })
  grid::convertWidth(grid::grobWidth(grid::textGrob(x, gp = grid::gpar(fontfamily = font, fontsize = 15, fontface = "bold"))), "inches", valueOnly = TRUE)
}

dress <- function(p) {
  g <- asNamespace("ggplot2"); theme <- g$theme; blank <- g$element_blank()
  # A theme without a page of its own, such as theme_void(), writes in black on ours.
  if (isTRUE(attr(p$theme, "complete")) && is.null(p$theme$plot.background$fill)) p <- p + theme(text = g$element_text(colour = style$fg))
  if (inherits(p$coordinates, c("CoordPolar", "CoordRadial", "CoordSf", "CoordMap"))) return(p)
  drawn <- function(...) any(vapply(p$layers, function(l) inherits(l$geom, c(...)), logical(1)))
  only <- function(...) all(vapply(p$layers, function(l) inherits(l$geom, c(...)), logical(1)))
  set <- function(name) !is.null(p$theme[[name]])
  copy <- function(layer) { force(layer); g$ggproto(NULL, layer) } # it finds its parent later, by name, so the name has to keep its meaning
  p$scales <- p$scales$clone()
  for (k in seq_along(p$scales$scales)) if (inherits(old <- p$scales$scales[[k]], "ScaleDiscrete") && any(old$aesthetics %in% c("colour", "fill"))) local({
    was <- old; p$scales$scales[[k]] <<- g$ggproto(NULL, was, map = function(self, ...) soften(g$ggproto_parent(was, self)$map(...)))
  })
  for (k in seq_along(p$layers)) for (a in intersect(c("colour", "fill"), names(p$layers[[k]]$aes_params))) if (!identical(new <- soften(p$layers[[k]]$aes_params[[a]]), p$layers[[k]]$aes_params[[a]])) {
    p$layers[[k]] <- copy(p$layers[[k]]); p$layers[[k]]$aes_params[[a]] <- new
  }
  built <- g$ggplot_build(p); panels <- nrow(built$layout$layout); data <- built$data
  flipped <- inherits(p$coordinates, "CoordFlip")
  # The scale of what is across the page and of what goes up it.
  across <- if (flipped) "y" else "x"; up <- if (flipped) "x" else "y"
  scales <- list(x = built$layout$panel_scales_x[[1]], y = built$layout$panel_scales_y[[1]])
  names_on <- function(a) scales[[a]]$is_discrete()
  bars <- drawn("GeomBar", "GeomCol"); flat <- names_on(up) && !names_on(across)
  value <- if (flat) across else up; other <- setdiff(c("x", "y"), value)
  own <- function(a) p$scales$has_scale(a)
  label <- function(a) { l <- p$labels[[a]]; if (is.character(l) && length(l) == 1 && nzchar(l)) l }

  # The unit goes under the title, and a percentage on the numbers themselves.
  unit <- ""
  for (a in c("x", "y")) if (!is.null(label(a)) && grepl("\\s*\\((%|percent)\\)$", label(a)) && !own(a) && !names_on(a)) {
    p$labels[[a]] <- sub("\\s*\\((%|percent)\\)$", "", label(a)); if (a == value) unit <- "%"
  }
  if (!is.null(label("title")) && !is.null(label(value)) && is.null(p$labels$subtitle) && panels == 1) { p$labels$subtitle <- label(value); p$labels[value] <- list(NULL) }

  # Grid lines only where a value is read from them.
  off <- function(p, a) if (set(paste0("panel.grid.major.", a)) || set("panel.grid.major")) p else p + do.call(theme, stats::setNames(list(blank), paste0("panel.grid.major.", a)))
  paths <- only("GeomLine", "GeomRibbon", "GeomArea", "GeomPoint", "GeomHline", "GeomVline", "GeomText") && drawn("GeomLine")
  for (a in c("x", "y")) if (names_on(if (flipped) setdiff(c("x", "y"), a) else a)) p <- off(p, a)
  if (paths || (bars && !flat)) p <- off(p, "x")
  written <- bars && drawn("GeomText")
  if (written) {
    p <- off(off(p, "x"), "y")
    a <- paste0("axis.text.", if (flat) "x" else "y"); if (!set(a)) p <- p + do.call(theme, stats::setNames(list(blank), a))
  }
  heights <- if (bars) unlist(lapply(data, function(d) c(d$ymin, d$ymax))); below <- bars && any(heights < 0, na.rm = TRUE)
  if ((bars || paths) && !below) p <- p + do.call(theme, stats::setNames(list(g$element_line(colour = style$line, linewidth = .4)), if (flat) "axis.line.y" else "axis.line.x"))
  if (below) p <- p + if (flat && !flipped) g$geom_vline(xintercept = 0, colour = style$line, linewidth = .4) else g$geom_hline(yintercept = 0, colour = style$line, linewidth = .4)

  # Names at the ends of the lines instead of a legend.
  ends <- NULL; line <- which(vapply(p$layers, function(l) class(l$geom)[1] == "GeomLine", logical(1)))
  colours <- p$scales$get_scales("colour"); keyed <- if (!is.null(built$plot$scales$get_scales("colour"))) built$plot$scales$get_scales("colour")
  if (paths && !flipped && panels == 1 && length(line) == 1 && !own("y") && !is.null(keyed) && keyed$is_discrete() && !set("legend.position") && inherits(scales$y, "ScaleContinuous")) {
    d <- data[[line]]; d <- d[stats::ave(d$x, d$group, FUN = max) == d$x, ]; d <- d[!duplicated(d$group), ]; pal <- keyed$map(keyed$get_limits())
    # Several lines can share a grey, so a line is named by its data: the value it ends on.
    from <- if (inherits(p$layers[[line]]$data, "waiver")) p$data else p$layers[[line]]$data; aes <- utils::modifyList(as.list(p$mapping), as.list(p$layers[[line]]$mapping))
    raw <- data.frame(key = as.character(rlang::eval_tidy(aes$colour, from)), x = as.numeric(rlang::eval_tidy(aes$x, from)), y = as.numeric(rlang::eval_tidy(aes$y, from))); raw <- raw[!is.na(raw$x) & !is.na(raw$y), ]
    raw <- raw[stats::ave(raw$x, raw$key, FUN = max) == raw$x, ]; keys <- keyed$get_limits(); raw$colour <- pal[match(raw$key, keys)]; raw$label <- keyed$get_labels()[match(raw$key, keys)]
    raw <- raw[order(raw$y), ]; d <- d[order(d$y), ]
    if (nrow(raw) == nrow(d) && all(abs(raw$y - d$y) < 1e-9 * max(1, abs(d$y))) && all(raw$colour == d$colour) && !anyNA(raw$label) && nrow(d) >= 2 && nrow(d) <= 7 && nrow(d) == length(keys) && diff(range(d$x)) < .02 * diff(range(data[[line]]$x))) {
      d$label <- raw$label; span <- diff(range(steps(scales$y$range$range))); at <- d$y; gap <- span * .062
      for (k in 1:200) { close <- which(diff(at) < gap * .999); if (!length(close)) break; for (i in close) { push <- (gap - at[i + 1] + at[i]) / 2; at[i] <- at[i] - push; at[i + 1] <- at[i + 1] + push } }
      back <- is_grey(d$colour); ends <- g$dup_axis(name = NULL, breaks = at, labels = d$label)
      p <- p + suppressWarnings(theme(legend.position = "none", axis.text.y.right = g$element_text(hjust = 0, size = 9.5, face = ifelse(back, "plain", "bold"), margin = g$margin(l = 7),
        colour = if (any(back)) ifelse(back, style$fg2, style$fg) else mix(d$colour, style$fg, .25))))
    }
  }
  hot <- if (bars && names_on(other)) { # which names are in colour among grey ones
    d <- data[[which(vapply(p$layers, function(l) inherits(l$geom, "GeomBar"), logical(1)))[1]]]; hue <- !is_grey(d$fill); if (any(hue) && !all(hue)) sort(unique(round(as.numeric((if (flat && !flipped) d$y else d$x)[hue]))))
  }
  if (length(hot) && !set("legend.position")) p <- p + theme(legend.position = "none")
  if (is.null(ends) && !set("legend.position")) p <- p + theme(legend.position = "top", legend.justification = "left", legend.margin = g$margin(if (is.null(p$labels$subtitle)) 7 else 0, 0, 0, 0), legend.box.spacing = grid::unit(11, "pt"))
  if (is.null(ends) && !set("legend.location") && "legend.location" %in% names(formals(theme))) p <- p + theme(legend.location = "plot")
  if (length(line) && any(vapply(line, function(k) any(!is.na(data[[k]]$colour) & is_grey(data[[k]]$colour)), logical(1)))) for (k in line) { # those in colour in front
    l <- p$layers[[k]]; rows <- data[[k]]; if (is.data.frame(p$data) && inherits(l$data, "waiver") && !is.null(p$mapping$colour)) {
      key <- as.character(rlang::eval_tidy(p$mapping$colour, p$data)); front <- keyed$get_limits()[!is_grey(keyed$map(keyed$get_limits()))]; p$data <- p$data[order(key %in% front), , drop = FALSE]
      if (is.null(p$mapping$group)) p$mapping$group <- rlang::expr(factor(!!p$mapping$colour, levels = !!c(setdiff(keyed$get_limits(), front), front)))
    }
  }

  # Bars stand on the baseline; numbers read 1,200 and 25%. Only on scales the code left alone.
  years <- function(a) { r <- scales[[a]]$range$range; is.numeric(r) && (a != value || all(r == round(r))) && r[1] >= 1500 && r[2] <= 2200 }
  plain <- function(a) !own(a) && identical(class(scales[[a]])[1], "ScaleContinuousPosition")
  for (a in c("x", "y")) if (plain(a)) {
    args <- list(labels = if (years(a)) g$waiver() else write_number(if (a == value) unit else ""))
    if (years(a)) args$breaks <- whole_years
    if (bars && a == value && !below) args$expand <- g$expansion(mult = c(0, if (written) .08 else .05))
    if (a == "y" && !flipped && (paths || (bars && !flat && !written))) args <- utils::modifyList(args, list(breaks = steps, limits = function(l) if (length(l) && all(is.finite(l))) range(steps(l)) else if (length(l)) l else c(0, 1), expand = g$expansion(0))) # the tallest value sits under a grid line
    if (paths && a == "x") args$expand <- g$expansion(0)
    if (a == "y" && !is.null(ends)) args$sec.axis <- ends
    p <- p + do.call(g[[paste0("scale_", a, "_continuous")]], args)
  }
  if (paths && !own("x") && inherits(scales$x, "ScaleContinuousDate")) p <- p + g$scale_x_date(expand = g$expansion(0))
  # One bar in colour among grey ones is what the figure is about: its name is bold too.
  if (length(hot)) {
    n <- length(scales[[other]]$get_limits()); side <- paste0("axis.text.", if (flat) "y" else "x"); lit <- seq_len(n) %in% hot
    if (!set(side)) p <- p + suppressWarnings(do.call(theme, stats::setNames(list(g$element_text(face = ifelse(lit, "bold", "plain"), colour = ifelse(lit, style$fg, style$fg2))), side)))
  }
  # Numbers written on the tiles of a heat map, in the ink that shows on each of them.
  tiles <- which(vapply(p$layers, function(l) inherits(l$geom, c("GeomTile", "GeomRaster")), logical(1)))[1]
  if (!is.na(tiles)) for (k in seq_along(p$layers)) if (inherits(p$layers[[k]]$geom, "GeomText") && is.null(p$layers[[k]]$aes_params$colour) && is.null(p$layers[[k]]$mapping$colour) && is.null(p$mapping$colour)) {
    at <- function(d) paste(d$PANEL, as.numeric(d$x), as.numeric(d$y)); under <- data[[tiles]]$fill[match(at(data[[k]]), at(data[[tiles]]))]
    if (!anyNA(under)) { p$layers[[k]] <- copy(p$layers[[k]]); p$layers[[k]]$aes_params$colour <- ink_on(under) }
  }
  # Values written at the end of the longest bar, and lines that end at the edge, aren't cut.
  if ((drawn("GeomText") || paths) && is.null(p$coordinates$limits$x) && is.null(p$coordinates$limits$y)) p$coordinates$clip <- "off"
  ramped <- function(a) { s <- built$plot$scales$get_scales(a); !is.null(s) && !s$is_discrete() }
  if (ramped("fill") || ramped("colour")) p <- p + theme(legend.key.width = grid::unit(34, "pt"), legend.key.height = grid::unit(6, "pt"))
  title <- p$labels$title; room <- grDevices::dev.size()[1] - .35
  if (is.character(title) && length(title) == 1 && nchar(title) > 40 && !grepl("\n", title)) {
    wide <- title_width(title)
    if (wide > room) p$labels$title <- paste(strwrap(title, ceiling(nchar(title) / ceiling(wide / room)) + 6), collapse = "\n")
  }
  p
}

ggplot_print <- NULL
apply_style <- function(msg) {
  style <<- msg[c("bg", "fg", "fg2", "line", "grid", "cycle", "format")]; style$muted <<- mix(msg$fg2, msg$bg, .62)
  grDevices::palette(unlist(msg$cycle))
  if (requireNamespace("ggplot2", quietly = TRUE)) {
    g <- asNamespace("ggplot2"); blank <- g$element_blank(); text <- g$element_text; quiet <- function(...) text(colour = msg$fg2, ...); margin <- g$margin
    g$theme_set(g$theme_minimal(base_size = 11, base_family = font) + g$theme(
      plot.background = g$element_rect(fill = msg$bg, colour = NA), text = text(colour = msg$fg),
      panel.grid.major = g$element_line(colour = msg$grid, linewidth = .38), panel.grid.minor = blank, axis.ticks = blank,
      axis.text = quiet(size = 9.5), axis.title.x = quiet(size = 9.5, hjust = 1, margin = margin(t = 9)), axis.title.y = quiet(size = 9.5, angle = 90, margin = margin(r = 9)),
      plot.title = text(face = "bold", size = 15, margin = margin(b = 5)), plot.subtitle = quiet(size = 10, margin = margin(b = 11)), plot.caption = quiet(size = 8.5, hjust = 0, margin = margin(t = 12)),
      plot.title.position = "plot", plot.caption.position = "plot", plot.margin = margin(9, 14, 9, 8),
      strip.text = quiet(face = "bold", hjust = 0, size = 10), legend.title = quiet(size = 9.5), legend.text = quiet(size = 9.5), legend.key.size = grid::unit(.72, "lines")))
    one <- msg$cycle[[1]]; light <- sum(grDevices::col2rgb(msg$bg)) > 382 # what a mark looks like when no colour is asked for
    for (d in list(list("bar", list(fill = one, colour = msg$bg, linewidth = .3)), list("col", list(fill = one, colour = msg$bg, linewidth = .3)), list("point", list(colour = one, size = 1.9)),
                   list("line", list(colour = one, linewidth = .95)), list("smooth", list(colour = msg$cycle[[min(2, length(msg$cycle))]], fill = msg$cycle[[min(2, length(msg$cycle))]], alpha = .15)), list("area", list(fill = one, alpha = .8)),
                   list("boxplot", list(fill = mix(msg$bg, one, .2), colour = msg$fg2)), list("violin", list(fill = mix(msg$bg, one, .3), colour = msg$fg2)), list("step", list(colour = one, linewidth = .95)), list("path", list(colour = one)),
                   list("errorbar", list(colour = msg$fg2)), list("linerange", list(colour = msg$fg2)), list("pointrange", list(colour = one)), list("segment", list(colour = msg$fg2)), list("function", list(colour = one)),
                   list("hline", list(colour = msg$fg2)), list("vline", list(colour = msg$fg2)), list("abline", list(colour = msg$fg2)), list("label", list(colour = msg$fg, fill = msg$bg, family = font)), list("density", list(colour = one, fill = one, alpha = .2)), list("text", list(colour = msg$fg, family = font, size = 3.2, fontface = "bold")),
                   list("tile", list(colour = msg$bg, linewidth = .6))))
      tryCatch(g$update_geom_defaults(d[[1]], d[[2]]), error = function(e) NULL)
    shown_as <- class(g$ggplot())[1]
    if (is.null(ggplot_print)) {
      ggplot_print <<- utils::getS3method("print", shown_as)
      registerS3method("print", shown_as, function(x, newpage = TRUE, ...) {
        p <- tryCatch(dress(x), error = function(e) NULL)
        # Looks never stop a step: a plot that can't be drawn in its new clothes is drawn as the code wrote it, on the page already open.
        if (is.null(p)) ggplot_print(x, newpage = newpage, ...) else tryCatch(ggplot_print(p, newpage = newpage, ...), error = function(e) ggplot_print(x, newpage = FALSE, ...))
        invisible(x)
      }, envir = baseenv())
    }
    ramp <- grDevices::colorRampPalette(c(mix(msg$bg, one, .14), one, mix(one, if (light) "black" else "white", .45)))(64)
    # ggplot2 has its own colours and ignores palette(). With more groups than these it falls back to its own.
    options(ggplot2.discrete.colour = unlist(msg$cycle), ggplot2.discrete.fill = unlist(msg$cycle),
            ggplot2.continuous.colour = function(..., n.breaks = 4, labels = write_number("")) g$scale_colour_gradientn(..., n.breaks = n.breaks, labels = labels, colours = ramp), ggplot2.continuous.fill = function(..., n.breaks = 4, labels = write_number("")) g$scale_fill_gradientn(..., n.breaks = n.breaks, labels = labels, colours = ramp))
  }
  list(id = msg$id, ok = TRUE)
}
