# Lathe's R kernel: one JSON command per line on stdin, one JSON reply per line on stdout.
# ops: run {code, trial} (trial: leave tables, variables, packages and random numbers as they were), load {name, path, types}, export {name, format}, sample {name, n}, profile {name}, style {bg, fg, fg2, line, grid, cycle, format},
# design {step, index} (what a logged model is made of), refit {step, index, column, versions} (fit it again with columns or rows left out)
if (!requireNamespace("jsonlite", quietly = TRUE)) {  # say what's missing instead of failing; Lathe offers to install it
  cat(sprintf('{"ready": false, "missing": ["jsonlite"], "version": "%s.%s"}\n', R.version$major, R.version$minor)); quit(save = "no")
}
suppressPackageStartupMessages(library(jsonlite))
args <- commandArgs(trailingOnly = TRUE)
work <- args[1]
plots_dir <- file.path(work, "plots"); tables_dir <- file.path(work, "tables")
dir.create(plots_dir, showWarnings = FALSE, recursive = TRUE)
dir.create(tables_dir, showWarnings = FALSE, recursive = TRUE)
options(width = 110, warn = 1)
seen <- new.env()  # name -> copy of each table after the last step, to spot changes
pages <- 0  # base and grid graphics both call these hooks once per new page
setHook("plot.new", function() pages <<- pages + 1)
setHook("grid.newpage", function() pages <<- pages + 1)
style <- list(bg = "white", fg = "black", fg2 = "gray30", line = "gray50", grid = "gray90", cycle = grDevices::palette())
ggplot_print <- NULL
# An axis of names needs no grid lines, one of numbers does. A plot that sets its own keeps them.
no_grid_for_names <- function(p) {
  named <- function(a) {
    m <- p$mapping[[a]]; if (is.null(m)) for (l in p$layers) if (!is.null(l$mapping[[a]])) { m <- l$mapping[[a]]; break }
    if (is.null(m)) return(FALSE)
    v <- rlang::eval_tidy(m, p$data); is.character(v) || is.factor(v) || is.logical(v)
  }
  for (a in c("x", "y")) if (named(a)) {
    side <- if (inherits(p$coordinates, "CoordFlip")) setdiff(c("x", "y"), a) else a
    if (is.null(p$theme[[paste0("panel.grid.major.", side)]]) && is.null(p$theme$panel.grid.major)) p <- p + do.call(ggplot2::theme, stats::setNames(list(ggplot2::element_blank()), paste0("panel.grid.major.", side)))
  }
  # Values written at the end of the longest bar aren't cut by the edge of the plot.
  drawn <- function(...) any(vapply(p$layers, function(l) inherits(l$geom, c(...)), logical(1)))
  if (drawn("GeomText") && drawn("GeomBar", "GeomCol") && is.null(p$theme$panel.grid.major)) p <- p + ggplot2::theme(panel.grid.major = ggplot2::element_blank())
  if (drawn("GeomText") && is.null(p$coordinates$limits$x) && is.null(p$coordinates$limits$y)) p$coordinates$clip <- "off"
  p
}
apply_style <- function(msg) {
  style <<- msg[c("bg", "fg", "fg2", "line", "grid", "cycle", "format")]
  grDevices::palette(unlist(msg$cycle))
  if (requireNamespace("ggplot2", quietly = TRUE)) {
    blank <- ggplot2::element_blank(); text <- ggplot2::element_text; quiet <- function(...) text(colour = msg$fg2, ...)
    ggplot2::theme_set(ggplot2::theme_minimal(base_size = 11) + ggplot2::theme(
      plot.background = ggplot2::element_rect(fill = msg$bg, colour = NA), text = text(colour = msg$fg),
      panel.grid.major = ggplot2::element_line(colour = msg$grid, linewidth = .35), panel.grid.minor = blank, axis.ticks = blank,
      axis.text = quiet(), axis.title.x = quiet(size = 10, margin = ggplot2::margin(t = 9)), axis.title.y = quiet(size = 10, angle = 90, margin = ggplot2::margin(r = 9)),
      plot.title = text(face = "bold", size = 13, margin = ggplot2::margin(b = 5)), plot.subtitle = quiet(size = 11, margin = ggplot2::margin(b = 10)), plot.caption = quiet(size = 9, hjust = 0),
      plot.title.position = "plot", plot.caption.position = "plot", plot.margin = ggplot2::margin(12, 24, 10, 10),
      strip.text = text(face = "bold", hjust = 0), legend.title = quiet(size = 10), legend.text = quiet(size = 10), legend.key.size = grid::unit(.9, "lines")))
    one <- msg$cycle[[1]] # what a mark looks like when no colour is asked for
    for (d in list(list("bar", list(fill = one, colour = msg$bg, linewidth = .3)), list("col", list(fill = one, colour = msg$bg, linewidth = .3)), list("point", list(colour = one, size = 1.9)),
                   list("line", list(colour = one, linewidth = .9)), list("smooth", list(colour = msg$cycle[[min(2, length(msg$cycle))]], fill = msg$line, alpha = .3)), list("area", list(fill = one, alpha = .25)),
                   list("boxplot", list(fill = msg$bg, colour = one)), list("density", list(colour = one, fill = one, alpha = .2)), list("text", list(colour = msg$fg2))))
      tryCatch(ggplot2::update_geom_defaults(d[[1]], d[[2]]), error = function(e) NULL)
    shown_as <- class(ggplot2::ggplot())[1]
    if (is.null(ggplot_print)) {
      ggplot_print <<- utils::getS3method("print", shown_as)
      registerS3method("print", shown_as, function(x, ...) ggplot_print(tryCatch(no_grid_for_names(x), error = function(e) x), ...), envir = baseenv())
    }
    # ggplot2 has its own colours and ignores palette(). With more groups than these it falls back to its own.
    options(ggplot2.discrete.colour = unlist(msg$cycle), ggplot2.discrete.fill = unlist(msg$cycle))
  }
  list(id = msg$id, ok = TRUE)
}
# 10 significant digits: by default jsonlite keeps 4 decimals, which turns an estimate of 0.00002 into 0.
reply <- function(x) { cat(toJSON(x, auto_unbox = TRUE, null = "null", force = TRUE, digits = I(10)), "\n", sep = ""); flush(stdout()) }

frames <- function() {
  names <- ls(globalenv())
  names[vapply(names, function(n) is.data.frame(get(n, globalenv())), logical(1))]
}
describe <- function(name, df) list(name = name, rows = nrow(df), cols = ncol(df),
  columns = lapply(seq_along(df), function(i) list(name = names(df)[i], type = class(df[[i]])[1])))

changed_tables <- function() {
  out <- list()
  for (name in frames()) {
    df <- get(name, globalenv())
    old <- if (exists(name, envir = seen, inherits = FALSE)) get(name, envir = seen) else NULL
    if (!is.null(old) && identical(old, df)) next
    diff <- NULL
    if (!is.null(old)) diff <- list(cols_before = ncol(old), rows_before = nrow(old), rows_after = nrow(df),
      added_columns = I(setdiff(names(df), names(old))), removed_columns = I(setdiff(names(old), names(df))))
    assign(name, df, envir = seen)
    out[[length(out) + 1]] <- c(describe(name, df), list(diff = diff))
  }
  out
}

# Tables cross to Python as Parquet when nanoparquet is installed: far faster than CSV, and types survive.
# Checked each time, so installing it from a step takes effect without restarting R.
parquet <- function() requireNamespace("nanoparquet", quietly = TRUE)

export_table <- function(msg) {
  df <- get(msg$name, globalenv())
  if (identical(msg$format, "parquet") && parquet()) {
    path <- file.path(tables_dir, paste0(msg$name, ".parquet"))
    nanoparquet::write_parquet(df, path)
  } else {
    path <- file.path(tables_dir, paste0(msg$name, ".csv"))
    utils::write.csv(df, path, row.names = FALSE)
  }
  list(id = msg$id, ok = TRUE, path = path)
}

# "datetime64[us, Europe/Madrid]" -> "Europe/Madrid". Times without a zone show as written, so UTC.
zone <- function(type) if (grepl(",", type)) trimws(sub(".*,\\s*([^]]+)\\]$", "\\1", type)) else "UTC"

load_table <- function(msg) {
  if (grepl("\\.parquet$", msg$path)) {
    df <- as.data.frame(nanoparquet::read_parquet(msg$path))
    for (col in msg$types) if (grepl("^datetime", col$type) && inherits(df[[col$name]], "POSIXct")) attr(df[[col$name]], "tzone") <- zone(col$type)
  } else {
    # Telling read.csv the types up front skips its guessing pass. Times arrive as seconds since 1970.
    classes <- vapply(msg$types, function(col) {
      t <- col$type
      if (grepl("^(datetime|float|int|uint|Int|Float)", t)) "numeric" else if (t %in% c("bool", "boolean")) "logical" else NA_character_
    }, character(1))
    names(classes) <- vapply(msg$types, function(col) col$name, character(1))
    df <- utils::read.csv(msg$path, check.names = FALSE, colClasses = classes[!is.na(classes)], comment.char = "", na.strings = c("", "NA"))
    for (col in msg$types) {
      if (!col$name %in% names(df)) next
      if (grepl("^datetime", col$type)) df[[col$name]] <- .POSIXct(df[[col$name]], tz = zone(col$type))
      else if (grepl("^date", col$type)) df[[col$name]] <- as.Date(df[[col$name]], format = "%Y-%m-%d")
    }
  }
  assign(msg$name, df, envir = globalenv()); assign(msg$name, df, envir = seen)
  list(id = msg$id, ok = TRUE)
}

models <- list()  # what log_model() recorded during the current step
fits <- new.env()  # step -> the fitted models it logged, in the same order, so they can be fitted again another way
step_id <- ""      # the step that is running

# Record a fitted model so Lathe can compare it with the others under Results.
# lm, glm and most models with AIC/BIC work as they are; pass test = list(y = ..., pred = ...) for held-out metrics.
# At most `most` evenly spaced values, at 4 significant figures: enough to draw and check, small to send.
thin <- function(x, most = 1500) { x <- as.numeric(x); if (length(x) > most) x <- x[round(seq(1, length(x), length.out = most))]; I(signif(x, 4)) }

# HC3 covariance of an unweighted lm's coefficients: standard errors that allow for uneven spread (as sandwich::vcovHC does).
hc3 <- function(model) {
  X <- stats::model.matrix(model)[, !is.na(stats::coef(model)), drop = FALSE]
  bread <- solve(crossprod(X))
  bread %*% crossprod(X * (stats::residuals(model) / (1 - stats::hatvalues(model)))) %*% bread
}

# Estimate, 95% interval and p-value per term, for models summary() gives a coefficient table for.
coefs_of <- function(model, robust = FALSE) tryCatch({
  co <- stats::coef(summary(model))
  if (robust) {
    se <- sqrt(diag(hc3(model))); df <- stats::df.residual(model); half <- stats::qt(0.975, df) * se
    return(lapply(seq_len(min(nrow(co), 40)), function(i) list(term = rownames(co)[i], est = co[i, 1], se = se[[i]], lo = co[i, 1] - half[[i]], hi = co[i, 1] + half[[i]], p = 2 * stats::pt(-abs(co[i, 1] / se[[i]]), df))))
  }
  ci <- if (inherits(model, "glm")) suppressMessages(stats::confint.default(model)) else stats::confint(model)
  rows <- seq_len(min(nrow(co), 40))
  lapply(rows, function(i) list(term = rownames(co)[i], est = co[i, 1], se = co[i, 2], lo = ci[i, 1], hi = ci[i, 2], p = if (ncol(co) >= 4) co[i, 4] else NULL))
}, error = function(e) NULL)

log_model <- function(name, model = NULL, metrics = list(), params = list(), task = NULL, target = NULL, test = NULL, robust = FALSE) {
  if (robust && (!identical(class(model)[1], "lm") || !is.null(stats::weights(model)))) stop("log_model(robust = TRUE) needs a plain, unweighted lm()")
  m <- list(); p <- list(); n <- NULL; coefs <- NULL; resid <- NULL
  if (!is.null(model)) {
    p$model <- class(model)[1]
    f <- tryCatch(stats::formula(model), error = function(e) NULL)
    if (!is.null(f)) { p$formula <- paste(deparse(f, width.cutoff = 500L), collapse = " "); if (is.null(target)) target <- if (length(f) == 3) paste(deparse(f[[2]]), collapse = " ") else "" }
    if (inherits(model, "lm") && !inherits(model, "glm")) { s <- summary(model); m$r2 <- s$r.squared; m$adj_r2 <- s$adj.r.squared }
    m$aic <- tryCatch(stats::AIC(model), error = function(e) NULL); m$bic <- tryCatch(stats::BIC(model), error = function(e) NULL)
    n <- tryCatch(stats::nobs(model), error = function(e) NULL)
    if (is.null(task)) task <- if (inherits(model, "glm") && identical(model$family$family, "binomial")) "classification" else "regression"
    coefs <- coefs_of(model, robust)
    if (task == "regression" && inherits(model, "lm")) resid <- tryCatch(list(fitted = thin(stats::fitted(model)), resid = thin(stats::residuals(model)), test = FALSE), error = function(e) NULL)
  }
  if (!is.null(test)) {
    y <- test$y; pred <- test$pred; n <- length(y)
    if (is.numeric(y) && !identical(task, "classification")) { m$r2 <- 1 - sum((y - pred)^2) / sum((y - mean(y))^2); m$rmse <- sqrt(mean((y - pred)^2)); m$mae <- mean(abs(y - pred)); resid <- list(fitted = thin(pred), resid = thin(y - pred), test = TRUE) }
    else m$accuracy <- mean(as.character(y) == as.character(pred))
  }
  if (nzchar(step_id)) assign(step_id, c(get0(step_id, envir = fits, inherits = FALSE), list(list(model = model, robust = robust))), envir = fits)
  m <- utils::modifyList(m, metrics); p <- utils::modifyList(p, params)
  m <- Filter(function(v) length(v) == 1 && is.numeric(v) && is.finite(v), m)
  models[[length(models) + 1]] <<- list(name = name, lang = "r", task = if (is.null(task)) "" else task, target = if (is.null(target)) "" else target,
    metrics = if (length(m)) m else structure(list(), names = character()), params = if (length(p)) lapply(p, function(v) if (length(v) == 1) v else paste(v, collapse = ", ")) else structure(list(), names = character()),
    n = if (is.null(n)) NULL else as.integer(n), coefs = if (is.null(coefs)) NULL else I(coefs), resid = resid, k = if (is.null(coefs)) NULL else length(coefs), robust = if (robust && !is.null(coefs)) "HC3" else NULL)
  invisible(NULL)
}

# A logged model with its data, checked to be one whose refits mean what they say.
refittable <- function(step, index) {
  logged <- get0(step, envir = fits, inherits = FALSE)
  if (length(logged) < index + 1) stop(structure(class = c("gone", "error", "condition"), list(message = "The model isn't in memory.", call = NULL)))
  model <- logged[[index + 1]]$model; kind <- class(model)[1]
  if (!identical(kind, "lm") && !identical(kind, "glm")) stop("This works for linear and generalized linear regressions: lm() and glm().")
  w <- if (kind == "glm") model$prior.weights else stats::weights(model)
  if (!is.null(w) && any(w != 1)) stop("This doesn't work yet for a model with weights.")
  if (!is.null(model$offset) && any(model$offset != 0)) stop("This doesn't work yet for a model with an offset.")
  X <- stats::model.matrix(model); keep <- !is.na(stats::coef(model))
  labels <- c("(Intercept)", attr(stats::terms(model), "term.labels"))[attr(X, "assign") + 1]
  d <- stats::cooks.distance(model); out <- !is.na(d) & d > 4 / length(d)  # the usual rule of thumb for influential rows
  X <- X[, keep, drop = FALSE]
  if (any(out) && qr(X[!out, , drop = FALSE])$rank < ncol(X)) out[] <- FALSE  # without those rows some term can't be estimated at all
  list(kind = kind, X = X, terms = labels[keep], out = unname(out), family = model$family,
       y = if (kind == "glm") model$y else stats::model.response(stats::model.frame(model)), own = if (isTRUE(logged[[index + 1]]$robust)) "HC3" else "usual")
}

design <- function(msg) {
  m <- refittable(msg$step, msg$index)
  list(id = msg$id, ok = TRUE, columns = I(colnames(m$X)), terms = I(m$terms), formula = TRUE, n = nrow(m$X), influential = sum(m$out),
       own = m$own, errors = I(if (m$kind == "lm") unique(c(m$own, "usual", "HC3")) else "usual"))
}

# One estimate per kind of error for each version. It works on the model's own columns, so a table that changed since can't slip in.
refit <- function(msg, seconds = 20) {
  m <- refittable(msg$step, msg$index); end <- proc.time()[["elapsed"]] + seconds; results <- list()
  for (v in msg$versions) {
    if (length(results) && proc.time()[["elapsed"]] > end) break
    rows <- if (isTRUE(v$calm)) !m$out else rep(TRUE, nrow(m$X))
    X <- m$X[rows, unlist(v$columns) + 1, drop = FALSE]; y <- m$y[rows]; name <- colnames(m$X)[msg$column + 1]
    made <- tryCatch({
      f <- if (m$kind == "lm") stats::lm.fit(X, y) else suppressWarnings(stats::glm.fit(X, y, family = m$family))
      if (m$kind == "glm" && !f$converged) stop("no fit")
      p <- f$rank; df <- nrow(X) - p; used <- colnames(X)[f$qr$pivot[seq_len(p)]]; at <- match(name, used)
      if (is.na(at)) stop("not estimated")
      R <- chol2inv(f$qr$qr[seq_len(p), seq_len(p), drop = FALSE]); est <- f$coefficients[[name]]
      lapply(unlist(v$errors), function(kind) {
        normal <- m$kind == "glm"  # as confint.default() and summary.glm() do
        known <- normal && m$family$family %in% c("binomial", "poisson")
        se <- if (kind == "HC3") { A <- X[, used, drop = FALSE]; h <- rowSums((A %*% R) * A); sqrt((R %*% crossprod(A * (f$residuals / (1 - h))) %*% R)[at, at]) }
          else sqrt(R[at, at] * if (known) 1 else sum(if (normal) f$weights * f$residuals^2 else f$residuals^2) / df)
        half <- se * if (normal) stats::qnorm(0.975) else stats::qt(0.975, df)
        one <- list(errors = kind, est = est, lo = est - half, hi = est + half, p = 2 * if (known) stats::pnorm(-abs(est / se)) else stats::pt(-abs(est / se), df), n = nrow(X))
        if (!all(vapply(one[-1], is.finite, logical(1)))) stop("not estimated")
        one
      })
    }, error = function(e) list())
    results[[length(results) + 1]] <- I(made)
  }
  list(id = msg$id, ok = TRUE, results = I(results))
}

# A device that keeps text as text and lines as lines, for print. cairo_pdf has every character; pdf() is always there.
vector_device <- function(pattern) {
  before <- grDevices::dev.cur()
  if (capabilities("cairo")) try(suppressWarnings(grDevices::cairo_pdf(pattern, width = 1100 / 144, height = 760 / 144, onefile = FALSE, bg = style$bg)), silent = TRUE)
  if (identical(grDevices::dev.cur(), before)) grDevices::pdf(pattern, width = 1100 / 144, height = 760 / 144, onefile = FALSE, bg = style$bg, useDingbats = FALSE)
}

# Remember the session, and return a function that puts it back. R copies a value only when it changes, so this is cheap.
remember <- function() {
  g <- globalenv(); before <- mget(ls(g, all.names = TRUE), envir = g); packages <- search(); folder <- getwd()
  opts <- options(); colours <- grDevices::palette(); theme <- if ("ggplot2" %in% loadedNamespaces()) ggplot2::theme_get()
  function() {
    rm(list = setdiff(ls(g, all.names = TRUE), names(before)), envir = g)
    list2env(before, envir = g)
    for (p in setdiff(search(), packages)) try(detach(p, character.only = TRUE), silent = TRUE)
    setwd(folder); options(opts); grDevices::palette(colours)
    if (!is.null(theme)) ggplot2::theme_set(theme)
  }
}

# A table to look at: its size, column types and first rows. Row names that say something become a column.
shown <- function(df, most = 200, na = "NA") {
  df <- as.data.frame(df)
  if (is.character(attr(df, "row.names"))) { df <- cbind(row = rownames(df), df); names(df)[1] <- "" }
  c(describe("trial", df), list(sample = paste(utils::capture.output(utils::write.csv(utils::head(df, most), row.names = FALSE, na = na)), collapse = "\n")))
}

# summary(a data frame): one row per column of the data, in place of a page of text. NULL for anything else.
columns_of <- function(v) {
  if (!inherits(v, "table") || !is.character(v) || length(dim(v)) != 2 || any(nzchar(rownames(v)))) return(NULL)
  cells <- unclass(v); if (!any(!is.na(cells)) || !all(grepl(":", cells[!is.na(cells)], fixed = TRUE))) return(NULL)
  known <- c("Min." = "Min", "1st Qu." = "25%", "Median" = "Median", "Mean" = "Mean", "3rd Qu." = "75%", "Max." = "Max", "NA's" = "Missing", "NAs" = "Missing")
  rows <- lapply(seq_len(ncol(cells)), function(j) {
    x <- cells[!is.na(cells[, j]), j]; first <- trimws(sub(":.*", "", x)); is <- first %in% names(known)
    out <- stats::setNames(rep(NA_character_, 7), unique(known)); out[known[first[is]]] <- trimws(sub("^[^:]*:", "", x[is]))
    rest <- x[!is]; label <- trimws(sub(":[^:]*$", "", rest)); value <- trimws(sub("^.*:", "", rest))
    text <- "Length" %in% label && any(c("Class", "N.unique") %in% label)
    c(Column = trimws(colnames(v)[j]), out, Values = if (text) (if ("N.unique" %in% label) (if (value[label == "N.unique"] == "1") "always the same text" else paste(value[label == "N.unique"], "different texts")) else "text") else if (any(label != "Mode")) paste(label[label != "Mode"], value[label != "Mode"], collapse = ", ") else NA)
  })
  df <- as.data.frame(do.call(rbind, rows), stringsAsFactors = FALSE)
  df <- df[c(TRUE, vapply(df[-1], function(x) !all(is.na(x)), TRUE))]
  utils::type.convert(df, as.is = TRUE)
}

# Counts, cross tables and matrices with named columns, as a table to look at. NULL for anything else.
as_table <- function(v) {
  if (is.data.frame(v)) return(v)
  if (!is.null(columns <- columns_of(v))) return(columns)
  if (!(is.numeric(v) || is.logical(v)) || !(is.table(v) || is.matrix(v))) return(NULL)
  names <- names(dimnames(v)); title <- function(i) if (length(names) >= i) names[i] else ""
  if (length(dim(v)) == 1) df <- data.frame(names(v), as.vector(v), stringsAsFactors = FALSE)
  else if (length(dim(v)) == 2 && !is.null(colnames(v)) && ncol(v) <= 60) df <- cbind(if (is.null(rownames(v))) as.character(seq_len(nrow(v))) else rownames(v), as.data.frame.matrix(v))
  else return(NULL)
  rownames(df) <- NULL
  if (length(dim(v)) == 1) names(df) <- c(title(1), if (is.integer(v)) "count" else "value")
  else names(df)[1] <- if (nzchar(title(1)) && nzchar(title(2))) paste(title(1), "/", title(2)) else title(1)
  df
}

# summary(lm), summary(glm) or a test, as what a reader looks for: its estimates and a few facts. NULL for anything else.
stats_of <- function(v) {
  facts <- list()
  fact <- function(label, value) if (length(value) && all(is.finite(value))) facts[[length(facts) + 1]] <<- list(label = label, value = if (length(value) > 1) I(unname(value)) else unname(value))
  if (inherits(v, "htest")) {
    fact(if (length(v$statistic)) names(v$statistic)[1] else "Statistic", v$statistic)
    for (i in seq_along(v$parameter)) fact(names(v$parameter)[i], v$parameter[[i]])
    fact("p", v$p.value)
    if (length(v$conf.int) == 2) fact(paste0(format(100 * attr(v$conf.int, "conf.level")), "% interval"), as.numeric(v$conf.int))
    for (i in seq_along(v$estimate)) fact(names(v$estimate)[i], v$estimate[[i]])
    other <- if (is.null(v$alternative)) "" else if (length(v$null.value) == 1) paste("Alternative: true", names(v$null.value), "is",
      switch(v$alternative, two.sided = "not equal to", less = "less than", greater = "greater than"), format(v$null.value)) else paste("Alternative:", v$alternative)
    return(list(title = trimws(v$method), about = paste(v$data.name, collapse = " "), facts = I(facts), note = other))
  }
  if (!inherits(v, c("summary.lm", "summary.glm")) || inherits(v, "summary.mlm")) return(NULL)
  co <- v$coefficients; glm <- inherits(v, "summary.glm")
  if (!is.matrix(co) || ncol(co) != 4) return(NULL)
  half <- co[, 2] * if (glm) stats::qnorm(0.975) else stats::qt(0.975, v$df[2])  # as confint.default() and confint.lm() do
  rows <- seq_len(min(nrow(co), 40)); num <- function(x) if (is.finite(x)) unname(x) else NULL
  coefs <- lapply(rows, function(i) list(term = rownames(co)[i], est = num(co[i, 1]), se = num(co[i, 2]), stat = num(co[i, 3]), lo = num(co[i, 1] - half[i]), hi = num(co[i, 1] + half[i]), p = num(co[i, 4])))
  fact("n", if (glm) v$df.null + 1 else length(v$residuals))
  if (glm) { fact("Null deviance", v$null.deviance); fact("Residual deviance", v$deviance); fact("AIC", v$aic) }
  else {
    fact("R\u00b2", v$r.squared); fact("Adj. R\u00b2", v$adj.r.squared)
    if (length(v$fstatistic) == 3) { f <- v$fstatistic; fact(sprintf("F(%g, %g)", f[2], f[3]), f[1]); fact("p of F", stats::pf(f[1], f[2], f[3], lower.tail = FALSE)) }
    fact("Residual SE", v$sigma)
  }
  left <- length(v$na.action); aliased <- sum(v$aliased)
  notes <- c(if (left) sprintf("%d %s with missing values left out", left, if (left == 1) "row" else "rows"),
    if (aliased) sprintf("%d %s not estimated: an exact combination of the others", aliased, if (aliased == 1) "term" else "terms"),
    if (nrow(co) > 40) sprintf("The first 40 of %d terms", nrow(co)))
  title <- if (!glm) "Linear regression" else switch(paste(v$family$family, v$family$link), "binomial logit" = "Logistic regression", "binomial probit" = "Probit regression", "poisson log" = "Poisson regression",
    sprintf("Generalized linear model, %s with %s link", v$family$family, v$family$link))
  list(title = title, about = paste(trimws(deparse(stats::formula(v$terms), width.cutoff = 500L)), collapse = " "), coefs = I(coefs), stat = if (grepl("^z", colnames(co)[3])) "z" else "t", facts = I(facts), note = paste(notes, collapse = ". "))
}

run <- function(msg) {
  trial <- isTRUE(msg$trial); blocks <- list(); told <- 0; where <- globalenv()
  if (trial) { put_back <- remember(); on.exit(put_back()); where <- new.env(parent = globalenv()) }
  models <<- list()
  step_id <<- if (is.null(msg$step)) "" else msg$step
  if (nzchar(step_id)) assign(step_id, NULL, envir = fits)
  t <- proc.time()[["elapsed"]]
  ext <- if (identical(style$format, "pdf")) "pdf" else "png"
  pattern <- file.path(plots_dir, paste0(msg$id, "-%d.", ext))
  if (ext == "pdf") vector_device(pattern) else grDevices::png(pattern, width = 1650, height = 1140, res = 216, bg = style$bg)
  dev <- grDevices::dev.cur()
  graphics::par(fg = style$line, col = style$fg, col.axis = style$fg2, col.lab = style$fg2, col.main = style$fg, col.sub = style$fg2, bty = "n", las = 1, tcl = 0, pch = 19, mgp = c(2.6, .6, 0))
  pages <<- 0
  lines <- character(); error <- NULL
  add <- function(x) { force(x); lines <<- c(lines, x) }  # force first: x's own messages also add lines
  # What has been printed since the last block, as text.
  so_far <- function() {
    text <- paste(lines[seq_along(lines) > told], collapse = "\n"); told <<- length(lines)
    if (nzchar(trimws(text))) blocks[[length(blocks) + 1]] <<- list(kind = "text", text = text)
  }
  shows <- function(v) {  # print a value; a table or a statistical result also gets a block of its own
    table <- tryCatch(as_table(v), error = function(e) NULL); stats <- if (is.null(table)) tryCatch(stats_of(v), error = function(e) NULL)
    if (is.null(table) && is.null(stats)) return(add(utils::capture.output(print(v))))
    block <- if (is.null(table)) list(kind = "stats", stats = stats) else tryCatch(list(kind = "table", table = shown(table, if (trial) 200 else if (is.character(v)) 60 else 10, if (is.character(v)) "" else "NA")), error = function(e) NULL)
    if (!is.null(block)) so_far()
    text <- utils::capture.output(print(v)); add(text)
    if (!is.null(block)) { told <<- length(lines); blocks[[length(blocks) + 1]] <<- c(block, list(text = paste(text, collapse = "\n"))) }
  }
  tryCatch({
    exprs <- parse(text = msg$code, keep.source = FALSE)
    for (e in as.list(exprs)) withCallingHandlers({
      # print(x), with nothing else in it, shows x just as x on its own would
      printed <- is.call(e) && identical(e[[1]], quote(print)) && length(e) == 2 && is.null(names(e)) && !identical(e[[2]], quote(...))
      v <- NULL
      add(utils::capture.output(v <- withVisible(eval(if (printed) e[[2]] else e, where))))
      if (v$visible || printed) shows(v$value)
    }, message = function(m) { add(sub("\n$", "", conditionMessage(m))); invokeRestart("muffleMessage") },
       warning = function(w) { add(paste("Warning:", gsub("\\s+", " ", conditionMessage(w)))); invokeRestart("muffleWarning") })
  }, error = function(e) error <<- conditionMessage(e))
  so_far()
  if (dev %in% grDevices::dev.list()) grDevices::dev.off(dev)
  files <- Sys.glob(file.path(plots_dir, paste0(msg$id, "-*.", ext)))
  if (pages == 0) { unlink(files); files <- character() }
  list(id = msg$id, ok = is.null(error), stdout = paste(lines, collapse = "\n"), error = error,
       plots = I(files), blocks = I(blocks), tables = if (trial) list() else changed_tables(), ms = round((proc.time()[["elapsed"]] - t) * 1000), parquet = parquet(), models = I(models))
}

reply(list(ready = TRUE, version = paste(R.version$major, R.version$minor, sep = "."), parquet = parquet()))
# Per column: missing, distinct, and either the distribution (numbers, times) or the most common values.
profile_df <- function(df, bins = 24, most = 200) {
  fin <- function(x) if (length(x) && is.finite(x)) unname(x) else NULL
  lapply(utils::head(names(df), most), function(nm) {
    x <- df[[nm]]
    v <- x[!is.na(x)]
    d <- list(name = nm, type = class(x)[1], missing = sum(is.na(x)), distinct = length(unique(v)), kind = "other")
    hist_of <- function(v, k) {
      lo <- min(v); hi <- max(v)
      if (lo == hi) return(length(v))
      tabulate(findInterval(v, seq(lo, hi, length.out = k + 1), rightmost.closed = TRUE, all.inside = TRUE), nbins = k)
    }
    if (is.logical(x) || is.factor(x) || is.character(x)) {
      d$kind <- "cat"
      tb <- utils::head(sort(table(as.character(v)), decreasing = TRUE), 5)
      d$top <- lapply(seq_along(tb), function(i) list(names(tb)[i], as.integer(tb[[i]])))
    } else if (inherits(x, c("Date", "POSIXct"))) {
      d$kind <- "time"
      if (length(v)) { d$min <- format(min(v)); d$max <- format(max(v)); d$hist <- I(hist_of(as.numeric(v), bins)) }
    } else if (is.numeric(x)) {
      d$kind <- "num"
      v <- v[is.finite(v)]
      if (length(v)) {
        q <- stats::quantile(v, c(.25, .5, .75), names = FALSE)
        d$min <- fin(min(v)); d$max <- fin(max(v)); d$mean <- fin(mean(v)); d$sd <- if (length(v) > 1) fin(stats::sd(v))
        d$q1 <- q[1]; d$median <- q[2]; d$q3 <- q[3]
        k <- min(bins, max(1, d$distinct))
        if (all(v == round(v)) && max(v) - min(v) + 1 <= 60 && max(v) > min(v)) k <- max(v) - min(v) + 1  # one bin per value
        d$hist <- I(hist_of(v, k))
      }
    }
    d
  })
}

con <- file("stdin", open = "r")
while (length(line <- readLines(con, n = 1)) > 0) {
  if (!nzchar(trimws(line))) next
  msg <- fromJSON(line, simplifyVector = TRUE, simplifyDataFrame = FALSE)
  out <- tryCatch(switch(msg$op,
    run = run(msg),
    style = apply_style(msg),
    design = design(msg),
    refit = refit(msg),
    load = load_table(msg),
    export = export_table(msg),
    profile = local({
      if (!exists(msg$name, envir = globalenv())) list(id = msg$id, ok = FALSE, error = paste("No table called", msg$name)) else {
        df <- get(msg$name, globalenv())
        list(id = msg$id, ok = TRUE, rows = nrow(df), columns = profile_df(df))
      }
    }),
    sample = local({
      if (!exists(msg$name, envir = globalenv())) list(id = msg$id, ok = FALSE, error = paste("No table called", msg$name)) else {
        df <- get(msg$name, globalenv()); n <- if (is.null(msg$n)) 20 else msg$n
        list(id = msg$id, ok = TRUE, table = describe(msg$name, df),
             sample = paste(utils::capture.output(utils::write.csv(utils::head(df, n), row.names = FALSE)), collapse = "\n"))
      }
    }),
    list(id = msg$id, ok = FALSE, error = paste("unknown op", msg$op))),
    error = function(e) list(id = msg$id, ok = FALSE, gone = inherits(e, "gone"), error = conditionMessage(e)))
  reply(out)
}
