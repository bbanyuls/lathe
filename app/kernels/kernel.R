# Lathe's R kernel: one JSON command per line on stdin, one JSON reply per line on stdout.
# ops: run {code}, load {name, path, types}, export {name, format}, sample {name, n}, profile {name}, style {bg, fg, fg2, line, grid, cycle}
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
apply_style <- function(msg) {
  style <<- msg[c("bg", "fg", "fg2", "line", "grid", "cycle")]
  grDevices::palette(unlist(msg$cycle))
  if (requireNamespace("ggplot2", quietly = TRUE)) {
    g <- ggplot2::theme_minimal(base_size = 11) + ggplot2::theme(
      plot.background = ggplot2::element_rect(fill = msg$bg, colour = NA),
      panel.grid = ggplot2::element_line(colour = msg$grid), text = ggplot2::element_text(colour = msg$fg),
      axis.text = ggplot2::element_text(colour = msg$fg2))
    ggplot2::theme_set(g)
  }
  list(id = msg$id, ok = TRUE)
}
reply <- function(x) { cat(toJSON(x, auto_unbox = TRUE, null = "null", force = TRUE), "\n", sep = ""); flush(stdout()) }

frames <- function() {
  names <- ls(globalenv())
  names[vapply(names, function(n) is.data.frame(get(n, globalenv())), logical(1))]
}
describe <- function(name, df) list(name = name, rows = nrow(df), cols = ncol(df),
  columns = lapply(names(df), function(c) list(name = c, type = class(df[[c]])[1])))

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

# Record a fitted model so Lathe can compare it with the others in the Models tab.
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
    return(lapply(seq_len(min(nrow(co), 40)), function(i) list(term = rownames(co)[i], est = co[i, 1], lo = co[i, 1] - half[[i]], hi = co[i, 1] + half[[i]], p = 2 * stats::pt(-abs(co[i, 1] / se[[i]]), df))))
  }
  ci <- if (inherits(model, "glm")) suppressMessages(stats::confint.default(model)) else stats::confint(model)
  rows <- seq_len(min(nrow(co), 40))
  lapply(rows, function(i) list(term = rownames(co)[i], est = co[i, 1], lo = ci[i, 1], hi = ci[i, 2], p = if (ncol(co) >= 4) co[i, 4] else NULL))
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
  m <- utils::modifyList(m, metrics); p <- utils::modifyList(p, params)
  m <- Filter(function(v) length(v) == 1 && is.numeric(v) && is.finite(v), m)
  models[[length(models) + 1]] <<- list(name = name, lang = "r", task = if (is.null(task)) "" else task, target = if (is.null(target)) "" else target,
    metrics = if (length(m)) m else structure(list(), names = character()), params = if (length(p)) lapply(p, function(v) if (length(v) == 1) v else paste(v, collapse = ", ")) else structure(list(), names = character()),
    n = if (is.null(n)) NULL else as.integer(n), coefs = if (is.null(coefs)) NULL else I(coefs), resid = resid, k = if (is.null(coefs)) NULL else length(coefs), robust = if (robust && !is.null(coefs)) "HC3" else NULL)
  invisible(NULL)
}

run <- function(msg) {
  models <<- list()
  t <- proc.time()[["elapsed"]]
  pattern <- file.path(plots_dir, paste0(msg$id, "-%d.png"))
  grDevices::png(pattern, width = 1100, height = 760, res = 144, bg = style$bg)
  dev <- grDevices::dev.cur()
  graphics::par(fg = style$line, col = style$fg, col.axis = style$fg2, col.lab = style$fg2, col.main = style$fg, col.sub = style$fg2, bty = "l", las = 1)
  pages <<- 0
  lines <- character(); error <- NULL
  add <- function(x) { force(x); lines <<- c(lines, x) }  # force first: x's own messages also add lines
  tryCatch({
    exprs <- parse(text = msg$code, keep.source = FALSE)
    for (e in exprs) {
      add(utils::capture.output(withCallingHandlers({
        v <- withVisible(eval(e, globalenv()))
        if (v$visible) print(v$value)
      }, message = function(m) { add(sub("\n$", "", conditionMessage(m))); invokeRestart("muffleMessage") },
         warning = function(w) { add(paste("Warning:", conditionMessage(w))); invokeRestart("muffleWarning") })))
    }
  }, error = function(e) error <<- conditionMessage(e))
  if (dev %in% grDevices::dev.list()) grDevices::dev.off(dev)
  files <- Sys.glob(file.path(plots_dir, paste0(msg$id, "-*.png")))
  if (pages == 0) { unlink(files); files <- character() }
  list(id = msg$id, ok = is.null(error), stdout = paste(lines, collapse = "\n"), error = error,
       plots = I(files), tables = changed_tables(), ms = round((proc.time()[["elapsed"]] - t) * 1000), parquet = parquet(), models = I(models))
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
    error = function(e) list(id = msg$id, ok = FALSE, error = conditionMessage(e)))
  reply(out)
}
