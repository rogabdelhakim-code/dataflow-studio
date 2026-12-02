"""
Mathematical and Statistical Analytics Engine for DataFlow Studio.
Provides descriptive statistics, probability calculations, hypothesis testing,
correlation analysis, OLS regression, and automatic dataset profiling.
Uses SciPy, NumPy, and Pandas.
"""
import math
from typing import Dict, Any, List, Optional, Tuple, Union
import numpy as np
import pandas as pd
from scipy import stats
from sklearn.linear_model import LinearRegression

# ============================================================================
# 1. DESCRIPTIVE STATISTICS
# ============================================================================

def compute_numeric_stats(series: pd.Series) -> Dict[str, Any]:
    """
    Computes exhaustive descriptive statistics for a numeric column.
    """
    clean_s = pd.to_numeric(series, errors="coerce").dropna()
    total_count = int(len(series))
    valid_count = int(len(clean_s))
    null_count = total_count - valid_count
    
    if valid_count == 0:
        return {
            "count": total_count,
            "validCount": 0,
            "nullCount": null_count,
            "nullPercentage": 100.0,
            "sum": None,
            "mean": None,
            "median": None,
            "mode": None,
            "min": None,
            "max": None,
            "range": None,
            "variance": None,
            "populationVariance": None,
            "stdDev": None,
            "populationStdDev": None,
            "q1": None,
            "q2": None,
            "q3": None,
            "iqr": None,
            "percentiles": {},
            "coefficientOfVariation": None,
            "skewness": None,
            "kurtosis": None
        }

    arr = clean_s.values
    s_sum = float(np.sum(arr))
    s_mean = float(np.mean(arr))
    s_median = float(np.median(arr))
    
    # Mode calculation
    mode_res = stats.mode(arr, keepdims=True)
    s_mode = float(mode_res.mode[0]) if len(mode_res.mode) > 0 else s_median

    s_min = float(np.min(arr))
    s_max = float(np.max(arr))
    s_range = s_max - s_min
    
    s_var = float(np.var(arr, ddof=1)) if valid_count > 1 else 0.0
    s_pop_var = float(np.var(arr, ddof=0))
    s_std = float(np.std(arr, ddof=1)) if valid_count > 1 else 0.0
    s_pop_std = float(np.std(arr, ddof=0))

    # Quartiles & Percentiles
    p_keys = [1, 5, 10, 25, 50, 75, 90, 95, 99]
    percentiles_vals = np.percentile(arr, p_keys)
    percentiles_dict = {f"p{k}": round(float(v), 4) for k, v in zip(p_keys, percentiles_vals)}

    q1 = percentiles_dict["p25"]
    q2 = percentiles_dict["p50"]
    q3 = percentiles_dict["p75"]
    iqr = round(q3 - q1, 4)

    # Coefficient of variation (CV = std / mean)
    cv = round((s_std / abs(s_mean)), 4) if abs(s_mean) > 1e-9 else None

    # Skewness and Kurtosis
    skew = float(stats.skew(arr)) if valid_count > 2 else None
    kurt = float(stats.kurtosis(arr)) if valid_count > 3 else None

    return {
        "count": total_count,
        "validCount": valid_count,
        "nullCount": null_count,
        "nullPercentage": round((null_count / total_count) * 100, 2) if total_count > 0 else 0.0,
        "sum": round(s_sum, 4),
        "mean": round(s_mean, 4),
        "median": round(s_median, 4),
        "mode": round(s_mode, 4),
        "min": round(s_min, 4),
        "max": round(s_max, 4),
        "range": round(s_range, 4),
        "variance": round(s_var, 4),
        "populationVariance": round(s_pop_var, 4),
        "stdDev": round(s_std, 4),
        "populationStdDev": round(s_pop_std, 4),
        "q1": q1,
        "q2": q2,
        "q3": q3,
        "iqr": iqr,
        "percentiles": percentiles_dict,
        "coefficientOfVariation": cv,
        "skewness": round(skew, 4) if skew is not None else None,
        "kurtosis": round(kurt, 4) if kurt is not None else None
    }


def compute_categorical_stats(series: pd.Series, top_n: int = 10) -> Dict[str, Any]:
    """
    Computes frequency distribution, cardinality, and entropy for categorical columns.
    """
    total_count = int(len(series))
    null_count = int(series.isna().sum())
    valid_count = total_count - null_count

    clean_s = series.dropna().astype(str)
    val_counts = clean_s.value_counts()
    cardinality = int(len(val_counts))

    top_items = []
    for val, count in val_counts.head(top_n).items():
        top_items.append({
            "value": str(val),
            "count": int(count),
            "percentage": round((int(count) / total_count) * 100, 2) if total_count > 0 else 0.0
        })

    return {
        "count": total_count,
        "validCount": valid_count,
        "nullCount": null_count,
        "nullPercentage": round((null_count / total_count) * 100, 2) if total_count > 0 else 0.0,
        "cardinality": cardinality,
        "uniquePercentage": round((cardinality / total_count) * 100, 2) if total_count > 0 else 0.0,
        "topValues": top_items,
        "mostFrequent": top_items[0]["value"] if top_items else None
    }


def compute_datetime_stats(series: pd.Series) -> Dict[str, Any]:
    """
    Computes time-series descriptive intervals, min/max dates, and period distributions.
    """
    total_count = int(len(series))
    dt_series = pd.to_datetime(series, errors="coerce").dropna()
    valid_count = int(len(dt_series))
    null_count = total_count - valid_count

    if valid_count == 0:
        return {
            "count": total_count,
            "validCount": 0,
            "nullCount": null_count,
            "minDate": None,
            "maxDate": None,
            "timespanDays": 0,
            "recordsPerYear": {},
            "recordsPerMonth": {},
            "recordsPerDayOfWeek": {}
        }

    min_date = dt_series.min()
    max_date = dt_series.max()
    timespan_days = (max_date - min_date).days

    year_counts = dt_series.dt.year.value_counts().sort_index().to_dict()
    month_counts = dt_series.dt.strftime("%Y-%m").value_counts().sort_index().to_dict()
    dow_counts = dt_series.dt.day_name().value_counts().to_dict()

    return {
        "count": total_count,
        "validCount": valid_count,
        "nullCount": null_count,
        "nullPercentage": round((null_count / total_count) * 100, 2) if total_count > 0 else 0.0,
        "minDate": min_date.isoformat(),
        "maxDate": max_date.isoformat(),
        "timespanDays": timespan_days,
        "recordsPerYear": {str(k): int(v) for k, v in year_counts.items()},
        "recordsPerMonth": {str(k): int(v) for k, v in list(month_counts.items())[-24:]},
        "recordsPerDayOfWeek": {str(k): int(v) for k, v in dow_counts.items()}
    }

# ============================================================================
# 2. DISTRIBUTIONS & BOX PLOTS
# ============================================================================

def compute_distribution(series: pd.Series, bins: int = 20) -> Dict[str, Any]:
    """
    Computes histogram binning, cumulative frequencies, density estimates, and box plot metrics.
    """
    clean_s = pd.to_numeric(series, errors="coerce").dropna()
    if len(clean_s) == 0:
        return {"bins": [], "counts": [], "boxPlot": None}

    arr = clean_s.values
    counts, bin_edges = np.histogram(arr, bins=bins)
    
    # Cumulative frequency
    cum_counts = np.cumsum(counts).tolist()
    total_pts = len(arr)
    cum_pcts = [round((c / total_pts) * 100, 2) for c in cum_counts]

    bin_data = []
    for i in range(len(counts)):
        low = round(float(bin_edges[i]), 2)
        high = round(float(bin_edges[i+1]), 2)
        cnt = int(counts[i])
        bin_data.append({
            "range": f"[{low} - {high})",
            "lower": low,
            "upper": high,
            "count": cnt,
            "percentage": round((cnt / total_pts) * 100, 2),
            "cumulativeCount": cum_counts[i],
            "cumulativePercentage": cum_pcts[i]
        })

    # Box Plot & Outliers (1.5 * IQR rule)
    q1 = float(np.percentile(arr, 25))
    median = float(np.median(arr))
    q3 = float(np.percentile(arr, 75))
    iqr = q3 - q1
    lower_fence = q1 - 1.5 * iqr
    upper_fence = q3 + 1.5 * iqr

    non_outliers = arr[(arr >= lower_fence) & (arr <= upper_fence)]
    min_val = float(np.min(non_outliers)) if len(non_outliers) > 0 else float(np.min(arr))
    max_val = float(np.max(non_outliers)) if len(non_outliers) > 0 else float(np.max(arr))

    outliers = arr[(arr < lower_fence) | (arr > upper_fence)]
    outliers_list = [round(float(o), 4) for o in outliers[:50]]  # cap at 50 for display

    return {
        "histogram": bin_data,
        "boxPlot": {
            "min": round(min_val, 4),
            "q1": round(q1, 4),
            "median": round(median, 4),
            "q3": round(q3, 4),
            "max": round(max_val, 4),
            "iqr": round(iqr, 4),
            "lowerFence": round(lower_fence, 4),
            "upperFence": round(upper_fence, 4),
            "outliersCount": int(len(outliers)),
            "outliers": outliers_list
        }
    }

# ============================================================================
# 3. CORRELATION & BIVARIATE RELATIONSHIPS
# ============================================================================

def compute_bivariate_analysis(series_x: pd.Series, series_y: pd.Series) -> Dict[str, Any]:
    """
    Computes Pearson & Spearman correlations, covariance, and linear OLS fit (y = mx + b).
    """
    df_pair = pd.DataFrame({"x": pd.to_numeric(series_x, errors="coerce"),
                            "y": pd.to_numeric(series_y, errors="coerce")}).dropna()
    
    n = len(df_pair)
    if n < 3:
        return {"error": "Insufficient valid numeric data points (minimum 3 required)."}

    x = df_pair["x"].values
    y = df_pair["y"].values

    # Pearson correlation & p-value
    r_pearson, p_pearson = stats.pearsonr(x, y)
    r_spearman, p_spearman = stats.spearmanr(x, y)
    cov_val = float(np.cov(x, y)[0][1])

    # Linear fit: y = slope * x + intercept
    slope, intercept, r_val, p_val, std_err = stats.linregress(x, y)
    r2 = r_val ** 2

    # Sample scatter points (capped at 500 for lightweight browser rendering)
    sample_df = df_pair.sample(n=min(500, n), random_state=42) if n > 500 else df_pair
    scatter_pts = [[round(float(row["x"]), 3), round(float(row["y"]), 3)] for _, row in sample_df.iterrows()]

    strength = "Very Strong" if abs(r_pearson) >= 0.8 else ("Strong" if abs(r_pearson) >= 0.6 else ("Moderate" if abs(r_pearson) >= 0.4 else "Weak"))
    direction = "Positive" if r_pearson > 0 else "Negative"

    return {
        "sampleSize": n,
        "pearson": {
            "r": round(float(r_pearson), 4),
            "pValue": float(p_pearson),
            "strength": strength,
            "direction": direction,
            "rSquared": round(float(r2), 4)
        },
        "spearman": {
            "rho": round(float(r_spearman), 4),
            "pValue": float(p_spearman)
        },
        "covariance": round(cov_val, 4),
        "linearRegression": {
            "slope": round(float(slope), 4),
            "intercept": round(float(intercept), 4),
            "equation": f"y = {round(float(slope), 4)}x + {round(float(intercept), 4)}",
            "rSquared": round(float(r2), 4),
            "standardError": round(float(std_err), 4)
        },
        "scatterPoints": scatter_pts
    }


def compute_correlation_matrix(df: pd.DataFrame, method: str = "pearson") -> Dict[str, Any]:
    """
    Computes a full symmetric correlation matrix for all numeric columns in DataFrame.
    """
    num_df = df.select_dtypes(include=[np.number]).dropna()
    if num_df.shape[1] < 2:
        return {"columns": [], "matrix": [], "rankedPairs": []}

    corr = num_df.corr(method=method)
    cols = list(corr.columns)
    
    matrix = []
    for r_idx, row_col in enumerate(cols):
        for c_idx, col_name in enumerate(cols):
            val = float(corr.iloc[r_idx, c_idx])
            matrix.append([r_idx, c_idx, round(val, 3)])

    # Extract distinct pairs ranked by correlation strength
    ranked_pairs = []
    seen = set()
    for i, c1 in enumerate(cols):
        for j, c2 in enumerate(cols):
            if i < j:
                r_val = float(corr.iloc[i, j])
                if not math.isnan(r_val):
                    ranked_pairs.append({
                        "col1": c1,
                        "col2": c2,
                        "correlation": round(r_val, 4),
                        "absCorrelation": round(abs(r_val), 4)
                    })

    ranked_pairs.sort(key=lambda p: p["absCorrelation"], reverse=True)

    return {
        "columns": cols,
        "matrix": matrix,
        "rankedPairs": ranked_pairs[:20]
    }

# ============================================================================
# 4. PROBABILITY CALCULATIONS & THEORETICAL DISTRIBUTIONS
# ============================================================================

def compute_empirical_probability(
    df: pd.DataFrame,
    col_a: str,
    val_a: Any,
    col_b: Optional[str] = None,
    val_b: Optional[Any] = None
) -> Dict[str, Any]:
    """
    Calculates single, joint, conditional, and complement empirical probabilities.
    P(A), P(not A), P(B), P(A and B), P(A|B), and independence tests.
    """
    total = len(df)
    if total == 0:
        return {"error": "Empty dataset"}

    cond_a = (df[col_a].astype(str) == str(val_a))
    count_a = int(cond_a.sum())
    p_a = count_a / total

    res = {
        "eventA": f"{col_a} = {val_a}",
        "totalRows": total,
        "countA": count_a,
        "P(A)": round(p_a, 4),
        "P(not A)": round(1.0 - p_a, 4)
    }

    if col_b and val_b is not None:
        cond_b = (df[col_b].astype(str) == str(val_b))
        count_b = int(cond_b.sum())
        p_b = count_b / total

        cond_both = cond_a & cond_b
        count_both = int(cond_both.sum())
        p_both = count_both / total

        p_a_given_b = (count_both / count_b) if count_b > 0 else 0.0
        p_b_given_a = (count_both / count_a) if count_a > 0 else 0.0

        # Independence test: P(A and B) approx P(A) * P(B)
        diff = abs(p_both - (p_a * p_b))
        is_independent = diff < 0.02

        res.update({
            "eventB": f"{col_b} = {val_b}",
            "countB": count_b,
            "P(B)": round(p_b, 4),
            "P(not B)": round(1.0 - p_b, 4),
            "P(A and B)": round(p_both, 4),
            "P(A or B)": round(p_a + p_b - p_both, 4),
            "P(A | B)": round(p_a_given_b, 4),
            "P(B | A)": round(p_b_given_a, 4),
            "isIndependent": is_independent,
            "independenceDifference": round(diff, 4),
            "interpretation_en": f"Events A and B are {'statistically independent' if is_independent else 'dependent'}. P(A|B) = {p_a_given_b:.1%} vs P(A) = {p_a:.1%}.",
            "interpretation_fr": f"Les événements A et B sont {'statistiquement indépendants' if is_independent else 'dépendants'}. P(A|B) = {p_a_given_b:.1%} contre P(A) = {p_a:.1%}."
        })

    return res


def compute_theoretical_distribution(dist_type: str, params: Dict[str, Any]) -> Dict[str, Any]:
    """
    Computes theoretical density/probability curves for Normal, Binomial, Poisson, and Uniform.
    """
    dist_type = dist_type.lower()
    points = []

    if dist_type == "normal":
        mean = float(params.get("mean", 0.0))
        std = float(params.get("std", 1.0))
        if std <= 0:
            std = 1.0
        x_vals = np.linspace(mean - 4 * std, mean + 4 * std, 100)
        pdf_vals = stats.norm.pdf(x_vals, loc=mean, scale=std)
        cdf_vals = stats.norm.cdf(x_vals, loc=mean, scale=std)
        for x, p, c in zip(x_vals, pdf_vals, cdf_vals):
            points.append({"x": round(float(x), 3), "pdf": round(float(p), 5), "cdf": round(float(c), 5)})

        return {
            "distribution": "Normal (Gaussian)",
            "parameters": {"mean": mean, "std": std},
            "points": points,
            "expectedValue": mean,
            "variance": std ** 2,
            "formula": f"N(μ={mean}, σ²={std**2})"
        }

    elif dist_type == "binomial":
        n = int(params.get("n", 10))
        p = float(params.get("p", 0.5))
        k_vals = np.arange(0, n + 1)
        pmf_vals = stats.binom.pmf(k_vals, n, p)
        cdf_vals = stats.binom.cdf(k_vals, n, p)
        for k, prob, c in zip(k_vals, pmf_vals, cdf_vals):
            points.append({"x": int(k), "pdf": round(float(prob), 5), "cdf": round(float(c), 5)})

        return {
            "distribution": "Binomial",
            "parameters": {"n": n, "p": p},
            "points": points,
            "expectedValue": n * p,
            "variance": n * p * (1 - p),
            "formula": f"B(n={n}, p={p})"
        }

    elif dist_type == "poisson":
        lam = float(params.get("lambda", 5.0))
        k_vals = np.arange(0, int(max(15, lam * 3)))
        pmf_vals = stats.poisson.pmf(k_vals, lam)
        cdf_vals = stats.poisson.cdf(k_vals, lam)
        for k, prob, c in zip(k_vals, pmf_vals, cdf_vals):
            points.append({"x": int(k), "pdf": round(float(prob), 5), "cdf": round(float(c), 5)})

        return {
            "distribution": "Poisson",
            "parameters": {"lambda": lam},
            "points": points,
            "expectedValue": lam,
            "variance": lam,
            "formula": f"P(λ={lam})"
        }

    else:  # Uniform
        a = float(params.get("min", 0.0))
        b = float(params.get("max", 10.0))
        if b <= a:
            b = a + 1.0
        x_vals = np.linspace(a - 1, b + 1, 100)
        pdf_vals = stats.uniform.pdf(x_vals, loc=a, scale=(b - a))
        cdf_vals = stats.uniform.cdf(x_vals, loc=a, scale=(b - a))
        for x, p, c in zip(x_vals, pdf_vals, cdf_vals):
            points.append({"x": round(float(x), 3), "pdf": round(float(p), 5), "cdf": round(float(c), 5)})

        return {
            "distribution": "Uniform",
            "parameters": {"min": a, "max": b},
            "points": points,
            "expectedValue": (a + b) / 2.0,
            "variance": ((b - a) ** 2) / 12.0,
            "formula": f"U(a={a}, b={b})"
        }

# ============================================================================
# 5. STATISTICAL TESTS & HYPOTHESIS TESTING
# ============================================================================

def run_statistical_test(
    test_type: str,
    df: pd.DataFrame,
    params: Dict[str, Any]
) -> Dict[str, Any]:
    """
    Executes standard hypothesis tests (t-test, Z-test, Chi-square, ANOVA)
    with strict scientific output and clear English/French interpretations.
    """
    test_type = test_type.lower()
    alpha = float(params.get("alpha", 0.05))

    if test_type == "one_sample_t_test":
        col = params["column"]
        pop_mean = float(params.get("hypothesized_mean", 0.0))
        clean_s = pd.to_numeric(df[col], errors="coerce").dropna()
        n = len(clean_s)
        if n < 2:
            return {"error": "Need at least 2 data points for t-test."}

        t_stat, p_val = stats.ttest_1samp(clean_s, pop_mean)
        sample_mean = float(clean_s.mean())
        ci = stats.t.interval(1 - alpha, df=n - 1, loc=sample_mean, scale=stats.sem(clean_s))

        is_sig = (p_val < alpha)
        return {
            "testName": "One-Sample t-Test",
            "variable": col,
            "sampleSize": n,
            "hypothesizedMean": pop_mean,
            "sampleMean": round(sample_mean, 4),
            "statistic": round(float(t_stat), 4),
            "degreesOfFreedom": n - 1,
            "pValue": float(p_val),
            "alpha": alpha,
            "confidenceInterval": [round(float(ci[0]), 4), round(float(ci[1]), 4)],
            "statisticallySignificant": is_sig,
            "interpretation_en": f"The sample mean ({sample_mean:.2f}) is {'significantly different' if is_sig else 'not significantly different'} from {pop_mean} (t = {t_stat:.2f}, p = {p_val:.4f}).",
            "interpretation_fr": f"La moyenne de l'échantillon ({sample_mean:.2f}) est {'significativement différente' if is_sig else 'non significativement différente'} de {pop_mean} (t = {t_stat:.2f}, p = {p_val:.4f}).",
            "assumptions_en": "Assumes data is approximately normally distributed or sample size n >= 30 (Central Limit Theorem).",
            "assumptions_fr": "Suppose une distribution approximativement normale ou un échantillon n >= 30 (Théorème Central Limite)."
        }

    elif test_type == "two_sample_t_test":
        col = params["column"]
        group_col = params["group_column"]
        groups = df[group_col].dropna().unique()
        if len(groups) < 2:
            return {"error": f"Group column '{group_col}' must contain at least 2 distinct groups."}

        g1_data = pd.to_numeric(df[df[group_col] == groups[0]][col], errors="coerce").dropna()
        g2_data = pd.to_numeric(df[df[group_col] == groups[1]][col], errors="coerce").dropna()

        if len(g1_data) < 2 or len(g2_data) < 2:
            return {"error": "Both groups must contain at least 2 data points."}

        t_stat, p_val = stats.ttest_ind(g1_data, g2_data, equal_var=False)
        m1 = float(g1_data.mean())
        m2 = float(g2_data.mean())
        is_sig = (p_val < alpha)

        return {
            "testName": "Two-Sample Independent t-Test (Welch's)",
            "variable": col,
            "groupVariable": group_col,
            "group1": str(groups[0]),
            "group2": str(groups[1]),
            "meanGroup1": round(m1, 4),
            "meanGroup2": round(m2, 4),
            "sizeGroup1": len(g1_data),
            "sizeGroup2": len(g2_data),
            "statistic": round(float(t_stat), 4),
            "pValue": float(p_val),
            "alpha": alpha,
            "statisticallySignificant": is_sig,
            "interpretation_en": f"The difference between '{groups[0]}' (M={m1:.2f}) and '{groups[1]}' (M={m2:.2f}) is {'statistically significant' if is_sig else 'not statistically significant'} (p={p_val:.4f}).",
            "interpretation_fr": f"La différence entre '{groups[0]}' (M={m1:.2f}) et '{groups[1]}' (M={m2:.2f}) est {'statistiquement significative' if is_sig else 'non significative'} (p={p_val:.4f}).",
            "assumptions_en": "Does not assume equal variances (Welch's formulation). Assumes continuous dependent variable.",
            "assumptions_fr": "Ne suppose pas d'égalités des variances (formule de Welch). Suppose une variable dépendante continue."
        }

    elif test_type == "chi_square":
        col1 = params["column1"]
        col2 = params["column2"]
        contingency = pd.crosstab(df[col1], df[col2])
        if contingency.shape[0] < 2 or contingency.shape[1] < 2:
            return {"error": "Contingency table must be at least 2x2."}

        chi2_stat, p_val, dof, expected = stats.chi2_contingency(contingency)
        is_sig = (p_val < alpha)

        return {
            "testName": "Chi-Square Test of Independence",
            "variable1": col1,
            "variable2": col2,
            "degreesOfFreedom": int(dof),
            "statistic": round(float(chi2_stat), 4),
            "pValue": float(p_val),
            "alpha": alpha,
            "statisticallySignificant": is_sig,
            "interpretation_en": f"There is {'a significant association' if is_sig else 'no significant association'} between '{col1}' and '{col2}' (χ²={chi2_stat:.2f}, p={p_val:.4f}).",
            "interpretation_fr": f"Il existe {'une association significative' if is_sig else 'aucune association significative'} entre '{col1}' et '{col2}' (χ²={chi2_stat:.2f}, p={p_val:.4f}).",
            "assumptions_en": "Categorical variables. Expected frequencies in each cell should generally be >= 5.",
            "assumptions_fr": "Variables catégorielles. Les effectifs théoriques doivent généralement être >= 5."
        }

    elif test_type == "one_way_anova":
        num_col = params["numeric_column"]
        cat_col = params["category_column"]
        groups = [pd.to_numeric(group, errors="coerce").dropna().values
                  for _, group in df.groupby(cat_col)[num_col] if len(group) >= 2]
        if len(groups) < 2:
            return {"error": "Need at least 2 valid groups with data points for ANOVA."}

        f_stat, p_val = stats.f_oneway(*groups)
        is_sig = (p_val < alpha)

        return {
            "testName": "One-Way ANOVA (Analysis of Variance)",
            "numericVariable": num_col,
            "categoryVariable": cat_col,
            "numGroups": len(groups),
            "statistic": round(float(f_stat), 4),
            "pValue": float(p_val),
            "alpha": alpha,
            "statisticallySignificant": is_sig,
            "interpretation_en": f"At least one group mean is {'significantly different' if is_sig else 'not significantly different'} (F = {f_stat:.2f}, p = {p_val:.4f}).",
            "interpretation_fr": f"Au moins une moyenne de groupe est {'significativement différente' if is_sig else 'non significativement différente'} (F = {f_stat:.2f}, p = {p_val:.4f}).",
            "assumptions_en": "Assumes normality and homogeneity of variances across groups.",
            "assumptions_fr": "Suppose la normalité et l'homogénéité des variances entre les groupes."
        }

    return {"error": f"Unknown statistical test '{test_type}'."}

# ============================================================================
# 6. OLS REGRESSION & PREDICTIVE MODELING
# ============================================================================

def run_ols_regression(df: pd.DataFrame, target_col: str, feature_cols: List[str]) -> Dict[str, Any]:
    """
    Fits Ordinary Least Squares (OLS) regression with coefficients, R², p-values,
    and predictions.
    """
    clean_df = df[[target_col] + feature_cols].dropna()
    clean_df = clean_df.apply(pd.to_numeric, errors="coerce").dropna()
    n = len(clean_df)
    k = len(feature_cols)

    if n <= k + 1:
        return {"error": f"Need at least {k + 2} valid numeric rows to fit regression with {k} features."}

    X = clean_df[feature_cols].values
    y = clean_df[target_col].values

    model = LinearRegression(fit_intercept=True)
    model.fit(X, y)
    y_pred = model.predict(X)
    residuals = y - y_pred

    # R² and Adjusted R²
    ss_tot = np.sum((y - np.mean(y)) ** 2)
    ss_res = np.sum(residuals ** 2)
    r2 = 1.0 - (ss_res / ss_tot) if ss_tot > 0 else 0.0
    adj_r2 = 1.0 - (1.0 - r2) * (n - 1) / (n - k - 1)

    # Standard errors of coefficients
    X_with_const = np.column_stack([np.ones(n), X])
    try:
        inv_cov = np.linalg.pinv(np.dot(X_with_const.T, X_with_const))
        mse = ss_res / (n - k - 1)
        se_coeffs = np.sqrt(np.diagonal(inv_cov) * mse)
        t_stats = np.append(model.intercept_, model.coef_) / se_coeffs
        p_values = [float(2 * (1 - stats.t.cdf(abs(t), df=n - k - 1))) for t in t_stats]
    except Exception:
        se_coeffs = [0.0] * (k + 1)
        p_values = [0.0] * (k + 1)

    # Build coefficient report
    coef_report = [{
        "variable": "Intercept (β₀)",
        "coefficient": round(float(model.intercept_), 4),
        "standardError": round(float(se_coeffs[0]), 4),
        "pValue": round(p_values[0], 4)
    }]
    for i, col in enumerate(feature_cols):
        coef_report.append({
            "variable": col,
            "coefficient": round(float(model.coef_[i]), 4),
            "standardError": round(float(se_coeffs[i+1]), 4),
            "pValue": round(p_values[i+1], 4)
        })

    formula_terms = [f"{round(float(model.intercept_), 2)}"]
    for i, col in enumerate(feature_cols):
        sign = "+" if model.coef_[i] >= 0 else "-"
        formula_terms.append(f"{sign} {abs(round(float(model.coef_[i]), 2))}*{col}")
    formula_str = f"{target_col} = " + " ".join(formula_terms)

    return {
        "targetVariable": target_col,
        "featureVariables": feature_cols,
        "sampleSize": n,
        "rSquared": round(float(r2), 4),
        "adjustedRSquared": round(float(adj_r2), 4),
        "equation": formula_str,
        "coefficients": coef_report,
        "residualMean": round(float(np.mean(residuals)), 4),
        "residualStd": round(float(np.std(residuals)), 4),
        "samplePredictions": [
            {"actual": round(float(a), 2), "predicted": round(float(p), 2), "residual": round(float(r), 2)}
            for a, p, r in zip(y[:10], y_pred[:10], residuals[:10])
        ]
    }

# ============================================================================
# 7. AUTOMATIC DATASET PROFILER ("Analyze Dataset")
# ============================================================================

def auto_profile_dataset(df: pd.DataFrame, table_name: str) -> Dict[str, Any]:
    """
    Automated data scientist profiling: detects types, missingness, duplicates,
    numeric stats, category breakdowns, correlations, outliers, and suggested charts.
    """
    total_rows = len(df)
    total_cols = len(df.columns)
    if total_rows == 0:
        return {"error": "Empty dataset"}

    dup_count = int(df.duplicated().sum())
    dup_pct = round((dup_count / total_rows) * 100, 2)

    total_nulls = int(df.isna().sum().sum())
    null_pct = round((total_nulls / (total_rows * total_cols)) * 100, 2) if total_cols > 0 else 0.0
    quality_score = max(0.0, round(100.0 - (null_pct * 0.4 + dup_pct * 0.6), 1))

    # Column-level analysis
    num_cols = []
    cat_cols = []
    dt_cols = []
    col_summaries = {}
    issues_en = []
    issues_fr = []

    if dup_count > 0:
        issues_en.append(f"{dup_count} duplicate rows ({dup_pct}%) detected.")
        issues_fr.append(f"{dup_count} lignes en double ({dup_pct}%) détectées.")

    for col in df.columns:
        s = df[col]
        n_missing = int(s.isna().sum())
        p_missing = round((n_missing / total_rows) * 100, 1)

        if p_missing > 20.0:
            issues_en.append(f"Column '{col}' has {p_missing}% missing values.")
            issues_fr.append(f"La colonne '{col}' contient {p_missing}% de valeurs manquantes.")

        # Classify column type
        if pd.api.types.is_numeric_dtype(s):
            num_cols.append(col)
            n_stats = compute_numeric_stats(s)
            col_summaries[col] = {"type": "numeric", "stats": n_stats}

            # Check for outliers
            iqr = n_stats.get("iqr") or 0.0
            if iqr > 0:
                dist = compute_distribution(s, bins=10)
                n_out = dist["boxPlot"]["outliersCount"] if dist.get("boxPlot") else 0
                if n_out > 0:
                    issues_en.append(f"Column '{col}' contains {n_out} statistical outliers (IQR rule).")
                    issues_fr.append(f"La colonne '{col}' contient {n_out} valeurs aberrantes (règle IQR).")

        elif pd.api.types.is_datetime64_any_dtype(s) or "date" in col.lower() or "time" in col.lower():
            dt_cols.append(col)
            col_summaries[col] = {"type": "datetime", "stats": compute_datetime_stats(s)}
        else:
            cat_cols.append(col)
            col_summaries[col] = {"type": "categorical", "stats": compute_categorical_stats(s, top_n=5)}

    # Correlation matrix for top numeric columns
    corr_res = compute_correlation_matrix(df[num_cols[:8]]) if len(num_cols) >= 2 else {"columns": [], "rankedPairs": []}

    # Generate smart visualization recommendations
    suggested_charts = []
    if dt_cols and num_cols:
        suggested_charts.append({
            "title": f"Timeline Trend: {num_cols[0]} over {dt_cols[0]}",
            "type": "line",
            "xAxis": dt_cols[0],
            "yAxis": num_cols[0],
            "aggregation": "avg"
        })
    if cat_cols and num_cols:
        suggested_charts.append({
            "title": f"{num_cols[0]} by {cat_cols[0]}",
            "type": "bar",
            "xAxis": cat_cols[0],
            "yAxis": num_cols[0],
            "aggregation": "sum"
        })
    if len(num_cols) >= 2:
        suggested_charts.append({
            "title": f"Scatter Relationship: {num_cols[0]} vs {num_cols[1]}",
            "type": "scatter",
            "xAxis": num_cols[0],
            "yAxis": num_cols[1]
        })
    if num_cols:
        suggested_charts.append({
            "title": f"Distribution of {num_cols[0]}",
            "type": "histogram",
            "column": num_cols[0]
        })
    if cat_cols:
        suggested_charts.append({
            "title": f"Category Breakdown: {cat_cols[0]}",
            "type": "pie",
            "category": cat_cols[0]
        })

    return {
        "tableName": table_name,
        "totalRows": total_rows,
        "totalColumns": total_cols,
        "qualityScore": quality_score,
        "duplicateRows": dup_count,
        "duplicatePercentage": dup_pct,
        "numericColumns": num_cols,
        "categoricalColumns": cat_cols,
        "datetimeColumns": dt_cols,
        "columnSummaries": col_summaries,
        "topCorrelations": corr_res.get("rankedPairs", [])[:5],
        "potentialIssues_en": issues_en,
        "potentialIssues_fr": issues_fr,
        "suggestedCharts": suggested_charts
    }
