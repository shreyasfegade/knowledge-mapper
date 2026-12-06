"""Generate the bundled example graphs.

Runs the full Knowledge Mapper pipeline on a few hand-written educational texts
and writes each result to ``app/examples/<slug>.json``. Those files are seeded
into the database on startup (see ``app.examples_seed``) so the deployed demo
shows instant, zero-key example graphs.

Requires a working ``DEEPSEEK_API_KEY`` in the environment / backend/.env.

    cd backend
    python scripts/generate_examples.py            # all examples
    python scripts/generate_examples.py neural-networks   # one by slug
"""

import asyncio
import json
import os
import sys
import tempfile
import time

# Make the backend package importable when run as `python scripts/generate_examples.py`.
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from reportlab.lib.pagesizes import letter  # noqa: E402
from reportlab.lib.styles import getSampleStyleSheet  # noqa: E402
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer  # noqa: E402

EXAMPLES_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "app", "examples")
)

NEURAL_NETWORKS = """Introduction to Neural Networks

A neural network is a computational model loosely inspired by the structure of the biological brain. At its core sits the artificial neuron, a unit that takes several numeric inputs, multiplies each by a weight, sums them, adds a bias, and passes the result through an activation function. The weights and bias are the learnable parameters of the neuron.

The activation function is what gives a network its ability to model non-linear relationships. Without a non-linear activation, a stack of neurons would collapse into a single linear transformation, no matter how many layers it had. Common activation functions include the sigmoid, the hyperbolic tangent, and the rectified linear unit (ReLU). ReLU is popular because it is cheap to compute and mitigates the vanishing gradient problem.

Neurons are organised into layers. The input layer receives the raw features, one or more hidden layers transform the representation, and the output layer produces the prediction. A network with two or more hidden layers is called a deep network, which is where the term deep learning comes from. Connecting every neuron in one layer to every neuron in the next produces a fully connected, or dense, layer.

To train a network we need a way to measure how wrong its predictions are. This is the role of the loss function. For regression we often use mean squared error; for classification we use cross-entropy loss. The loss function depends on both the network's parameters and the training data.

Training is the process of adjusting the weights and biases to reduce the loss. The central algorithm is gradient descent. Gradient descent computes the gradient of the loss with respect to every parameter and nudges each parameter a small step in the direction that decreases the loss. The size of that step is controlled by the learning rate, a critical hyperparameter: too large and training diverges, too small and it crawls.

Computing the gradient efficiently in a deep network is done by backpropagation. Backpropagation applies the chain rule of calculus to propagate the error signal backwards from the output layer to the input layer, reusing intermediate results so that the gradient for every parameter is obtained in a single backward pass. Backpropagation therefore depends on the chain rule and produces the gradients that gradient descent consumes.

In practice we rarely compute the gradient over the entire dataset at once. Instead we use stochastic gradient descent, which estimates the gradient from a small random batch of examples. This makes each update cheaper and adds a useful amount of noise that can help escape poor local minima. Modern optimisers such as Adam build on stochastic gradient descent by adapting the learning rate per parameter using running estimates of the gradient.

A recurring danger is overfitting, where the network memorises the training data and fails to generalise to new examples. Regularisation techniques combat overfitting. Dropout randomly disables a fraction of neurons during training, forcing the network to build redundant representations. Weight decay penalises large weights in the loss function. Together these techniques improve generalisation, the ultimate goal of training.
"""

PHOTOSYNTHESIS = """Photosynthesis and Cellular Respiration

Photosynthesis is the process by which plants, algae, and some bacteria convert light energy into chemical energy stored in sugars. It is the foundation of nearly every food chain on Earth and the source of the oxygen in our atmosphere. The overall reaction takes carbon dioxide and water and, using light, produces glucose and oxygen.

The process happens inside the chloroplast, an organelle packed with the green pigment chlorophyll. Chlorophyll absorbs light most strongly in the blue and red parts of the spectrum and reflects green, which is why leaves appear green. The chloroplast contains stacked membranes called thylakoids and a surrounding fluid called the stroma.

Photosynthesis proceeds in two connected stages. The first stage is the light-dependent reactions, which occur in the thylakoid membranes. Here, absorbed light excites electrons in chlorophyll, splitting water molecules to release oxygen and producing two energy carriers: ATP and NADPH. The light-dependent reactions therefore depend on light and on water as an electron source.

The second stage is the Calvin cycle, also called the light-independent reactions, which takes place in the stroma. The Calvin cycle uses the ATP and NADPH produced by the light-dependent reactions to fix carbon dioxide into glucose. Because it consumes the products of the first stage, the Calvin cycle depends on the light-dependent reactions, even though it does not directly require light.

The glucose produced by photosynthesis is more than food; it is stored chemical energy. To release that energy, cells perform cellular respiration, in essence the reverse transformation. Cellular respiration breaks down glucose using oxygen to produce ATP, the universal energy currency of the cell, releasing carbon dioxide and water as by-products.

Cellular respiration occurs largely in the mitochondrion and unfolds in three steps. Glycolysis splits glucose into two molecules of pyruvate in the cytoplasm, yielding a small amount of ATP. The pyruvate then enters the citric acid cycle, also known as the Krebs cycle, which strips electrons from the carbon compounds and captures them on carrier molecules. Finally, the electron transport chain uses those high-energy electrons to drive the bulk production of ATP.

The two processes form an elegant cycle that links all life. Photosynthesis consumes carbon dioxide and water and produces glucose and oxygen; cellular respiration consumes glucose and oxygen and produces carbon dioxide and water. The oxygen released by photosynthesis enables respiration, and the carbon dioxide released by respiration feeds photosynthesis. ATP produced in both pathways powers the work of the cell, from building proteins to moving molecules across membranes.
"""

SUPPLY_DEMAND = """Supply, Demand, and Market Equilibrium

Economics studies how people allocate scarce resources, and few ideas are as central as supply and demand. Together they explain how prices form in a market and why they change. A market is any arrangement that brings buyers and sellers of a good together.

Demand describes the relationship between the price of a good and the quantity that buyers are willing and able to purchase. The law of demand states that, all else equal, as the price rises the quantity demanded falls, and as the price falls the quantity demanded rises. Plotted on a graph, this inverse relationship produces the downward-sloping demand curve.

Demand depends on more than price. Shifts in the entire demand curve are caused by changes in income, the prices of related goods, consumer tastes, and expectations about the future. A rise in income, for example, increases demand for most goods, shifting the demand curve to the right.

Supply describes the relationship between the price of a good and the quantity that sellers are willing to produce. The law of supply states that, all else equal, a higher price increases the quantity supplied, because higher prices make production more profitable. This produces the upward-sloping supply curve. Like demand, supply shifts in response to other factors, especially the cost of inputs and the state of technology. Better technology lowers production costs and shifts supply to the right.

The interaction of supply and demand determines the market price. Market equilibrium is the price at which the quantity demanded exactly equals the quantity supplied. At this equilibrium price the market clears, leaving neither a shortage nor a surplus. Equilibrium therefore depends on both the supply curve and the demand curve.

When the price sits above equilibrium, the quantity supplied exceeds the quantity demanded, producing a surplus. Sellers respond by cutting prices, pushing the market back toward equilibrium. When the price sits below equilibrium, the quantity demanded exceeds the quantity supplied, producing a shortage, and competition among buyers drives the price up. This self-correcting behaviour is what economists call the price mechanism.

Because price guides the decisions of millions of independent buyers and sellers, it acts as a signal that coordinates economic activity without any central planner. A rise in the equilibrium price tells producers to make more and consumers to buy less; a fall does the opposite. Understanding how shifts in supply and demand move the equilibrium is the key to predicting how events ripple through a market.
"""

STATISTICAL_INFERENCE = """Statistical Inference: From Samples to Conclusions

Statistics is the discipline of drawing conclusions about a population from a sample. A population is the complete set of individuals we care about; a sample is the subset we actually measure. Because we almost never observe the whole population, every conclusion we draw carries uncertainty, and the central project of statistical inference is to quantify that uncertainty honestly.

The bridge between sample and population is the idea of a random variable: a quantity whose value is determined by a chance process. A random variable is described by its probability distribution, which assigns probability to each possible outcome. Distributions are summarised by parameters, most importantly the mean, which locates the centre of the distribution, and the variance, which measures how widely values spread around that centre. The standard deviation is the square root of the variance and is expressed in the same units as the data, which makes it easier to interpret.

Two distributions dominate introductory statistics. The binomial distribution describes the number of successes in a fixed number of independent trials, each with the same probability of success. The normal distribution, also called the Gaussian, is the familiar symmetric bell curve, fully determined by its mean and standard deviation. The normal distribution matters far more than its shape suggests, because of a remarkable theorem.

That theorem is the central limit theorem. It states that if we draw independent samples of size n from almost any population with finite variance, the distribution of the sample mean approaches a normal distribution as n grows, regardless of the shape of the original population. The central limit theorem is the reason normal-based methods work so widely, and nearly every technique that follows depends on it.

To use the central limit theorem we need the sampling distribution: the distribution of a statistic across all possible samples of a given size. The sampling distribution of the sample mean has the same mean as the population but a smaller spread. That spread is the standard error, which equals the population standard deviation divided by the square root of the sample size. The standard error shrinking with the square root of n is why larger samples give more precise estimates, and why quadrupling the sample size only halves the uncertainty.

Estimation comes in two forms. A point estimate is a single best guess at a parameter, such as using the sample mean to estimate the population mean. An estimator is unbiased if its expected value equals the parameter it targets. A confidence interval is a range of plausible values, constructed so that the procedure captures the true parameter a specified proportion of the time across repeated sampling. A ninety-five percent confidence interval for a mean is typically the point estimate plus or minus about two standard errors. Confidence intervals therefore depend directly on the standard error and, through it, on the central limit theorem.

Hypothesis testing is the other main mode of inference. We begin with a null hypothesis, a specific claim of no effect or no difference, and an alternative hypothesis representing what we suspect instead. We then compute a test statistic, which measures how far the observed data fall from what the null hypothesis predicts, expressed in units of standard error.

From the test statistic we obtain a p-value: the probability, assuming the null hypothesis is true, of observing a result at least as extreme as the one we got. A small p-value means the data would be surprising if the null hypothesis held. Crucially, the p-value is not the probability that the null hypothesis is true, and misreading it this way is the most common error in applied statistics.

We compare the p-value to a significance level, conventionally five percent, chosen before seeing the data. If the p-value falls below the significance level we reject the null hypothesis. This decision rule can fail in two ways. A Type I error is rejecting a true null hypothesis, a false positive, and its long-run rate is exactly the significance level we chose. A Type II error is failing to reject a false null hypothesis, a false negative.

The complement of the Type II error rate is statistical power: the probability of detecting a real effect when one exists. Power increases with sample size, with the size of the true effect, and with lower variance in the data. Because power depends on sample size, planning an adequate sample before running a study is what separates an informative experiment from an inconclusive one. Underpowered studies waste effort and produce unreliable literature.

Which test to use depends on what is known. The z-test applies when the population standard deviation is known, which is rare. The t-test replaces it with the sample standard deviation and compensates using the t-distribution, which has heavier tails than the normal to reflect the extra uncertainty. As the sample size grows, the t-distribution converges to the normal, so the t-test generalises the z-test.

Comparing more than two groups introduces a new problem. Running many pairwise tests inflates the chance of at least one false positive, a phenomenon called the multiple comparisons problem. Analysis of variance, or ANOVA, addresses this by testing all group means simultaneously with a single F-test. When many tests genuinely must be run, corrections such as the Bonferroni adjustment lower the per-test significance level to control the overall error rate.

A different tool is regression. Linear regression models a continuous outcome as a straight-line function of one or more predictors, estimating the coefficients by ordinary least squares, which minimises the sum of squared residuals. A residual is the difference between an observed value and the value the model predicts. The coefficient of determination, R-squared, reports the proportion of variance in the outcome explained by the model. Regression relies on assumptions: linearity, independent observations, constant residual variance, and approximately normal residuals. Checking residual plots is how those assumptions are tested in practice.

Correlation measures the strength and direction of a linear association between two variables, on a scale from minus one to plus one. Correlation does not imply causation, because a lurking confounding variable may influence both quantities. This is why the randomised controlled experiment is so valuable: random assignment breaks the link between treatment and confounders, which is what licenses a causal conclusion. Observational studies can only support causal claims when confounding is explicitly modelled and argued.

Two practical cautions close the picture. Statistical significance is not practical significance: with a large enough sample, a trivially small effect will produce a small p-value, so effect sizes and confidence intervals should always be reported alongside p-values. And selective reporting, sometimes called p-hacking, invalidates every guarantee above, because the error rates assume the analysis was specified before the data were examined. Pre-registration of the analysis plan is the standard defence.
"""

MOLECULAR_BIOLOGY = """Molecular Biology: From Gene to Protein

Every living cell stores its instructions in deoxyribonucleic acid, or DNA. Understanding how those instructions are stored, copied, and expressed is the foundation of modern biology and medicine.

DNA is a polymer built from four nucleotides, each consisting of a deoxyribose sugar, a phosphate group, and one of four nitrogenous bases: adenine, thymine, guanine, and cytosine. The sugar and phosphate groups link into a backbone, and the bases project inward. Two strands wind around each other to form the double helix, held together by hydrogen bonds between paired bases.

Base pairing is exquisitely specific: adenine pairs only with thymine, and guanine only with cytosine. This complementary base pairing is the single most important structural fact in molecular biology, because it means each strand carries all the information needed to rebuild the other. Every process that copies or reads genetic information depends on it.

The two strands run in opposite directions, a property called antiparallel orientation. Each strand has a five-prime end and a three-prime end, named for carbon positions on the sugar. Antiparallel orientation has profound consequences for how DNA is copied, because the enzymes that build new strands can only work in one direction.

A gene is a stretch of DNA that encodes a functional product. In eukaryotes, DNA is wound around histone proteins to form chromatin, which condenses further into chromosomes. Chromatin packaging is not merely storage: how tightly a region is packed determines whether genes there can be read at all, which makes chromatin structure a layer of gene regulation in its own right.

Before a cell divides it must copy its entire genome, a process called DNA replication. Replication is semiconservative: each daughter molecule contains one original strand and one newly synthesised strand. The process begins when helicase unwinds the double helix at an origin of replication, creating a replication fork. DNA polymerase then synthesises the new strand, adding nucleotides complementary to the template.

Because DNA polymerase can only add nucleotides to the three-prime end, and because the strands are antiparallel, the two new strands are built differently. The leading strand is synthesised continuously toward the fork. The lagging strand must be built in short pieces called Okazaki fragments, running away from the fork, which DNA ligase later joins together. This asymmetry is a direct consequence of antiparallel orientation combined with the directional constraint of the polymerase.

Replication is remarkably accurate because DNA polymerase proofreads its own work, excising mismatched nucleotides. Errors that escape proofreading are caught by mismatch repair. When repair fails, the change becomes a mutation, a permanent alteration in the sequence. Mutations are the raw material of evolution and also the origin of genetic disease, so the fidelity of replication sits at the centre of both.

Expressing a gene takes two steps, summarised by the central dogma: DNA is transcribed into RNA, and RNA is translated into protein. The central dogma organises everything that follows.

Transcription is the synthesis of RNA from a DNA template. RNA polymerase binds a promoter, a regulatory sequence upstream of the gene, unwinds the helix, and builds a complementary RNA strand. RNA differs from DNA in three ways: it uses ribose instead of deoxyribose, uracil instead of thymine, and is usually single stranded. Transcription depends on complementary base pairing exactly as replication does.

In eukaryotes the initial transcript is not ready for use. It undergoes RNA processing: a five-prime cap and a poly-A tail are added to protect the molecule and aid export, and non-coding stretches called introns are removed by splicing, joining the coding exons together. Alternative splicing lets one gene produce several distinct proteins by including different combinations of exons, which is a major reason humans have far more proteins than genes. The finished molecule is messenger RNA, which carries the message out of the nucleus.

Translation converts the messenger RNA sequence into a chain of amino acids. The genetic code maps each three-base codon to one amino acid. The code is degenerate, meaning several codons can specify the same amino acid, which buffers the effect of some mutations. Translation occurs on the ribosome, built from ribosomal RNA and proteins, which has binding sites for messenger RNA and for transfer RNA.

Transfer RNA is the adapter that makes the code physical. Each transfer RNA carries a specific amino acid at one end and displays a three-base anticodon at the other. The anticodon pairs with the matching codon on the messenger RNA, delivering the correct amino acid to the growing chain. Once again complementary base pairing is the mechanism.

Translation proceeds in three phases. Initiation assembles the ribosome at the start codon, AUG, which also codes for methionine. Elongation adds amino acids one at a time, forming peptide bonds between them. Termination occurs at a stop codon, which no transfer RNA recognises, releasing the finished polypeptide.

A polypeptide is not yet a functional protein. It must fold into a specific three-dimensional shape, often assisted by chaperone proteins. Protein structure is described at four levels: the primary structure is the amino acid sequence; the secondary structure comprises local patterns such as alpha helices and beta sheets stabilised by hydrogen bonds; the tertiary structure is the overall three-dimensional fold of one chain; and the quaternary structure describes how multiple chains assemble. Because shape determines function, a misfolded protein is usually useless and sometimes actively harmful, which is the basis of several neurodegenerative diseases.

Cells do not express every gene at once. Gene regulation determines which genes are active, in which cells, and when. In bacteria, related genes are often grouped into an operon controlled by a single promoter; the lac operon, which switches on the enzymes for lactose metabolism only when lactose is present, is the classic example. Eukaryotic regulation is more elaborate, using transcription factors that bind enhancer and silencer sequences, sometimes far from the gene they control, together with chromatin remodelling that exposes or hides regions of DNA.

Layered on top is epigenetics: heritable changes in gene expression that do not alter the underlying sequence. DNA methylation typically silences genes, while chemical modification of histones loosens or tightens chromatin. Epigenetic marks let identical genomes produce radically different cell types, which is how a single fertilised egg gives rise to neurons, muscle, and skin.

These mechanisms are also the toolkit of biotechnology. The polymerase chain reaction exploits DNA polymerase and complementary base pairing to amplify a chosen sequence exponentially. DNA sequencing reads the order of bases directly. CRISPR-Cas9 uses a guide RNA that base-pairs with a target sequence, directing a nuclease to cut at that precise location so the sequence can be edited. Each of these tools is a practical application of the same base-pairing principle that holds the double helix together.
"""

EXAMPLES = [
    {
        "slug": "statistical-inference",
        "title": "Statistical Inference & Hypothesis Testing",
        "filename": "Statistical Inference.pdf",
        "text": STATISTICAL_INFERENCE,
    },
    {
        "slug": "molecular-biology",
        "title": "Molecular Biology — From Gene to Protein",
        "filename": "Molecular Biology - Gene to Protein.pdf",
        "text": MOLECULAR_BIOLOGY,
    },
    {
        "slug": "neural-networks",
        "title": "Introduction to Neural Networks",
        "filename": "Introduction to Neural Networks.pdf",
        "text": NEURAL_NETWORKS,
    },
    {
        "slug": "photosynthesis",
        "title": "Photosynthesis & Cellular Respiration",
        "filename": "Photosynthesis and Cellular Respiration.pdf",
        "text": PHOTOSYNTHESIS,
    },
    {
        "slug": "supply-and-demand",
        "title": "Supply, Demand & Market Equilibrium",
        "filename": "Supply, Demand and Market Equilibrium.pdf",
        "text": SUPPLY_DEMAND,
    },
]


def _build_pdf(text: str, path: str) -> None:
    doc = SimpleDocTemplate(path, pagesize=letter)
    styles = getSampleStyleSheet()
    flow = []
    for block in text.strip().split("\n\n"):
        flow.append(Paragraph(block.replace("\n", " "), styles["Normal"]))
        flow.append(Spacer(1, 10))
    doc.build(flow)


async def _generate_one(ex: dict) -> None:
    from app.services.text_extractor import extract_text
    from app.services.text_cleaner import clean_text
    from app.services.global_understanding import async_extract_global_understanding
    from app.services.concept_extractor import async_extract_concepts
    from app.services.hierarchy_assembly import assemble_hierarchy
    from app.services.topology_inference import async_assemble_topology
    from app.services.graph_transformer import transform_graph
    from app.config import MAX_RESPONSE_TEXT_CHARS

    slug = ex["slug"]
    print(f"\n=== {slug} ===", flush=True)
    t0 = time.monotonic()

    pdf_path = os.path.join(tempfile.gettempdir(), f"{slug}.pdf")
    _build_pdf(ex["text"], pdf_path)
    cleaned = clean_text(extract_text(pdf_path))

    gu = await async_extract_global_understanding(cleaned)
    raw_concepts = await async_extract_concepts(cleaned, global_understanding=gu)
    concepts = assemble_hierarchy(raw_concepts)
    relationships, hubs = await async_assemble_topology(concepts, global_understanding=gu)
    graph = transform_graph(concepts, relationships, hubs)

    text_truncated = len(cleaned) > MAX_RESPONSE_TEXT_CHARS
    result = {
        "document_id": f"example-{slug}",
        "filename": ex["filename"],
        "char_count": len(cleaned),
        "text": cleaned[:MAX_RESPONSE_TEXT_CHARS] if text_truncated else cleaned,
        "text_truncated": text_truncated,
        "global_understanding": gu if isinstance(gu, dict) else {},
        "concepts": concepts,
        "relationships": relationships,
        "hub_concepts": hubs,
        "graph": graph,
        "is_example": True,
        "example_title": ex["title"],
    }

    os.makedirs(EXAMPLES_DIR, exist_ok=True)
    out = os.path.join(EXAMPLES_DIR, f"{slug}.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)

    print(
        f"  saved {os.path.relpath(out)} — "
        f"{len(graph.get('nodes', []))} nodes, {len(graph.get('edges', []))} edges, "
        f"{len(hubs)} hubs in {time.monotonic() - t0:.0f}s",
        flush=True,
    )


async def main(slugs: list[str]) -> None:
    targets = [e for e in EXAMPLES if not slugs or e["slug"] in slugs]
    if not targets:
        print(f"No example matches {slugs}. Available: {[e['slug'] for e in EXAMPLES]}")
        sys.exit(1)
    for ex in targets:
        await _generate_one(ex)
    print(f"\nDone. Generated {len(targets)} example(s) into {os.path.relpath(EXAMPLES_DIR)}.")


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1:]))
