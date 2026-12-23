# Plots the way code tends to write them. The last pass has to finish every one of them, without adding warnings
# or cutting off anything that was drawn. Prints those that fail, or "all finished". Needs ggplot2.
# Run by test/e2e/plots.ts inside the app's R, where dress() is defined.
library(ggplot2)
set.seed(1)
names4 <- c("Alpha", "Beta", "Gamma", "Delta"); four <- data.frame(n = names4, v = c(1, 2, 3, 4), e = c(.5, .5, .5, 1.8))
long <- data.frame(year = rep(1990:2020, 3), g = rep(names4[1:3], each = 31), v = c(replicate(3, cumsum(rnorm(31)))))
dates <- transform(long, day = as.Date("2020-01-01") + year - 1990)
cases <- list(
  "nothing at all" = ggplot(),
  "no layers" = ggplot(four, aes(n, v)),
  "no rows" = ggplot(four[0, ], aes(n, v)) + geom_col() + labs(title = "None", y = "Number"),
  "names at line ends" = ggplot(long, aes(year, v, colour = g)) + geom_line() + labs(title = "Three lines", y = "Index (%)"),
  "names with a missing end" = ggplot(transform(long, v = ifelse(g == "Beta" & year > 2010, NA, v)), aes(year, v, colour = g)) + geom_line() + labs(title = "Gaps"),
  "only missing values" = ggplot(transform(long, v = NA_real_), aes(year, v)) + geom_line() + labs(title = "None"),
  "one value" = ggplot(data.frame(x = 1, y = 1), aes(x, y)) + geom_line() + geom_point() + labs(title = "One", y = "Number"),
  "lines and their intervals" = ggplot(long, aes(year, v, colour = g, fill = g)) + geom_ribbon(aes(ymin = v - 2, ymax = v + 2), alpha = .2, colour = NA) + geom_line() + labs(title = "Bands", y = "Index"),
  "a reference line" = ggplot(long, aes(year, v, colour = g)) + geom_hline(yintercept = 20) + geom_line() + labs(title = "Far from it", y = "Index"),
  "dates" = ggplot(dates, aes(day, v, colour = g)) + geom_line() + labs(title = "Dates", y = "Index"),
  "a factor worked out on the way" = ggplot(long, aes(year, v, colour = factor(toupper(g)), group = g)) + geom_line(),
  "data in the layer" = ggplot() + geom_line(data = long, aes(year, v, colour = g)) + labs(title = "In the layer", y = "Index"),
  "log scale" = ggplot(long, aes(year, exp(v), colour = g)) + geom_line() + scale_y_log10() + labs(title = "Log", y = "Index"),
  "panels" = ggplot(long, aes(year, v)) + geom_line() + facet_wrap(~g, scales = "free_y") + labs(title = "Panels", y = "Index"),
  "a grid of panels" = ggplot(mtcars, aes(wt, mpg)) + geom_point() + facet_grid(cyl ~ gear) + labs(title = "Grid"),
  "bars with intervals" = ggplot(four, aes(n, v)) + geom_col() + geom_errorbar(aes(ymin = v - e, ymax = v + e), width = .2) + labs(title = "Intervals", y = "Number"),
  "bars without a value" = ggplot(transform(four, v = c(1, NA, 2, 3)), aes(n, v)) + geom_col() + labs(title = "A gap", y = "Number"),
  "bars below zero" = ggplot(transform(four, v = c(1, -2, 3, 0)), aes(n, v)) + geom_col() + labs(title = "Both ways", y = "Change (%)"),
  "bars lying down" = ggplot(four, aes(v, reorder(n, v))) + geom_col() + geom_text(aes(label = v), hjust = -.3) + labs(title = "Lying down", x = "Number", y = NULL),
  "bars turned" = ggplot(four, aes(reorder(n, v), v)) + geom_col() + geom_text(aes(label = v), hjust = -.3) + coord_flip() + labs(title = "Turned", x = NULL, y = "Number"),
  "one bar in colour" = ggplot(four, aes(reorder(n, v), v, fill = n == "Delta")) + geom_col() + scale_fill_manual(values = c("grey75", "#0b84a5")) + coord_flip() + labs(title = "One stands out", x = NULL, y = "Number"),
  "stacked shares" = ggplot(mtcars, aes(factor(cyl), fill = factor(gear))) + geom_bar(position = "fill") + scale_y_continuous(labels = function(x) paste0(100 * x, "%")) + labs(title = "Shares", fill = "Gears"),
  "histogram" = ggplot(faithful, aes(eruptions)) + geom_histogram(bins = 30) + labs(title = "Histogram", y = "Eruptions"),
  "histogram and density" = ggplot(faithful, aes(eruptions, after_stat(density))) + geom_histogram(bins = 30) + geom_density() + labs(title = "Both"),
  "boxes" = ggplot(iris, aes(Species, Sepal.Length, fill = Species)) + geom_boxplot() + geom_jitter(width = .1) + labs(title = "Boxes", y = "Length"),
  "violins" = ggplot(iris, aes(Species, Sepal.Length)) + geom_violin() + labs(title = "Violins", y = "Length"),
  "tiles" = ggplot(expand.grid(a = 1:5, b = 1:7), aes(a, b, fill = a * b)) + geom_tile() + labs(title = "Tiles", fill = "Share (%)"),
  "numbers on tiles" = ggplot(expand.grid(a = 1:5, b = 1:7), aes(a, b, fill = a * b)) + geom_tile() + geom_text(aes(label = a * b)) + labs(title = "Numbers on tiles"),
  "years in tens" = ggplot(data.frame(year = 2015:2024, v = 1:10), aes(year, v)) + geom_line() + labs(title = "Years", y = "Number"),
  "all in one grey" = ggplot(long, aes(year, v, group = g)) + geom_line(colour = "grey75") + geom_line(data = long[long$g == "Beta", ], colour = "#0b84a5") + labs(title = "One in front", y = "Index"),
  "estimates" = ggplot(four, aes(v, n)) + geom_vline(xintercept = 0) + geom_pointrange(aes(xmin = v - e, xmax = v + e)) + labs(title = "Estimates", x = "Effect (%)", y = NULL),
  "dots with a trend" = ggplot(mtcars, aes(wt, mpg, colour = factor(cyl))) + geom_point() + geom_smooth(method = "lm", formula = y ~ x) + labs(title = "Trend", y = "Miles per gallon"),
  "dots by value" = ggplot(mtcars, aes(wt, mpg, colour = hp, size = disp)) + geom_point() + labs(title = "By value", y = "Miles per gallon"),
  "areas" = ggplot(long, aes(year, abs(v), fill = g)) + geom_area() + labs(title = "Areas", y = "Number"),
  "steps" = ggplot(data.frame(t = 1:5, s = c(1, .8, .5, .4, .2)), aes(t, s)) + geom_step() + labs(title = "Steps", y = "Survival (%)"),
  "pie" = ggplot(four, aes("", v, fill = n)) + geom_col() + coord_polar("y") + theme_void() + labs(title = "Pie"),
  "limits set by the code" = ggplot(four, aes(n, v)) + geom_col() + coord_cartesian(ylim = c(2, 4)) + labs(title = "Zoomed", y = "Number"),
  "two axes" = ggplot(long[1:31, ], aes(year, v)) + geom_line() + scale_y_continuous(sec.axis = sec_axis(~ . * 2, name = "Twice")) + labs(title = "Two axes", y = "Once"),
  "a title as an expression" = ggplot(mtcars, aes(wt, mpg)) + geom_point() + labs(title = expression(R^2 == .8), y = expression(x^2)),
  "a theme of its own" = ggplot(long, aes(year, v, colour = g)) + geom_line() + theme_bw() + theme(legend.position = "bottom", axis.text.y = element_text(size = 6)) + labs(title = "Own theme", y = "Index")
)
drawn <- function(p) {
  said <- character(); spans <- NULL
  withCallingHandlers({
    b <- ggplot_build(p); ggplot_gtable(b)
    spans <- lapply(b$layout$panel_params, function(v) list(x = range(v$x.range, v$x$continuous_range), y = range(v$y.range, v$y$continuous_range)))
  }, warning = function(w) { said <<- c(said, conditionMessage(w)); invokeRestart("muffleWarning") }, message = function(m) invokeRestart("muffleMessage"))
  if (inherits(p$coordinates, "CoordFlip")) spans <- lapply(spans, function(s) list(x = s$y, y = s$x))
  list(built = b, said = said, spans = spans)
}
failed <- character()
for (name in names(cases)) tryCatch({
  now <- drawn(dress(cases[[name]])); before <- drawn(cases[[name]])
  if (length(new <- setdiff(now$said, before$said))) stop("new warning: ", new[1])
  if (!name %in% c("pie", "limits set by the code")) for (d in now$built$data) for (a in c("x", "y")) {
    v <- unlist(d[intersect(names(d), c(a, paste0(a, c("min", "max"))))]); v <- as.numeric(v[is.finite(as.numeric(v))]); s <- now$spans
    low <- min(vapply(s, function(x) min(x[[a]]), 0)); high <- max(vapply(s, function(x) max(x[[a]]), 0))
    if (length(v) && (min(v) < low - 1e-6 || max(v) > high + 1e-6)) stop(sprintf("drawn from %.3g to %.3g, shown from %.3g to %.3g", min(v), max(v), low, high))
  }
  if (name == "numbers on tiles" && length(unique(now$built$data[[2]]$colour)) < 2) stop("the palest and the darkest tile have their number in the same ink")
  if (name == "years in tens" && any(grepl(".", now$built$layout$panel_params[[1]]$x$get_labels(), fixed = TRUE))) stop("a year with decimals")
  gone <- sum(vapply(before$built$data, function(d) sum(!is.na(d$y)), 0)) - sum(vapply(now$built$data[seq_along(before$built$data)], function(d) sum(!is.na(d$y)), 0))
  if (gone > 0) stop(gone, " values lost")
}, error = function(e) failed <<- c(failed, paste0(name, ": ", conditionMessage(e))))
cat(if (length(failed)) paste(failed, collapse = "\n") else "all finished")
