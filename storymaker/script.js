import { pipeline } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6';

const storyArea = document.getElementById('story-area');
const userInput = document.getElementById('user-input');
const submitBtn = document.getElementById('submit-btn');
const copyBtn = document.getElementById('copy-btn');
const resetBtn = document.getElementById('reset-btn');
const editBtn = document.getElementById('edit-btn');
const saveBtn = document.getElementById('save-btn');
const userInputWrapper = document.getElementById('user-input-wrapper');
const submitBtnWrapper = document.getElementById('submit-btn-wrapper');
const status = document.getElementById('status');
const errorMessage = document.getElementById('error-message');

const loadModelBtn = document.getElementById('load-model-btn');
const modelSelect = document.getElementById('model-select');
const customModelInput = document.getElementById('custom-model-input');
const customModelContainer = document.getElementById('custom-model-container');
const taskTypeSelect = document.getElementById('task-type-select');
const taskTypeContainer = document.getElementById('task-type-container');
const gameUiContainer = document.getElementById('game-ui-container');

// Set initial state based on current selections
if (taskTypeContainer) {
    if (modelSelect.value && modelSelect.value !== 'custom') {
        // If a model is already selected (like the default recommended model) and it's not 'custom', hide task type
        taskTypeContainer.classList.add('d-none');
    } else {
        // If custom model is selected or no specific model, show task type
        taskTypeContainer.classList.remove('d-none');
    }
}

if (customModelContainer) {
    if (modelSelect.value === 'custom') {
        // If 'custom' is selected, show the custom model input
        customModelContainer.classList.remove('d-none');
    } else {
        // Otherwise, hide the custom model input
        customModelContainer.classList.add('d-none');
    }
}

// Add event listener to model select to show/hide task type and custom model input based on selection
modelSelect.addEventListener('change', function() {
    if (this.value === 'custom') {
        // If 'custom' is selected, show both custom model input and task type selector
        if (customModelContainer) {
            customModelContainer.classList.remove('d-none');
        }
        if (taskTypeContainer) {
            taskTypeContainer.classList.remove('d-none');
        }
    } else {
        // If a predefined model is selected, hide custom model input and hide task type selector
        if (customModelContainer) {
            customModelContainer.classList.add('d-none');
        }
        if (taskTypeContainer) {
            taskTypeContainer.classList.add('d-none');
        }
    }
});

// Add event listener to custom model input to update task type visibility
customModelInput.addEventListener('input', function() {
    if (this.value.trim() !== '') {
        // If custom model is being entered, ensure task type selector is visible
        if (taskTypeContainer) {
            taskTypeContainer.classList.remove('d-none');
        }
    }
});

const STORY_KEY = 'storymaker_story_content';
const INPUT_KEY = 'storymaker_user_input';
const loadingOverlay = document.getElementById('loading-overlay');
const generatingOverlay = document.getElementById('generating-overlay');
const generatingStatus = document.getElementById('generating-status');

let generator = null;
let currentModel = null;
let currentTask = null;
let isGenerating = false;
let statusInterval = null;

const generationMessages = [
    "Spinning words into gold... just kidding, still processing.",
    "Teaching the AI to write better than Shakespeare... almost there.",
    "Your story is being crafted by digital elves. Please wait.",
    "The AI is having an existential crisis. Give it a moment.",
    "Counting the words... they're multiplying rapidly!",
    "Generating plot twists that even I didn't see coming.",
    "Consulting the ancient scrolls of storytelling.",
    "The AI is thinking... surprisingly, it's not about food.",
    "Summoning creativity from the void. Almost complete!",
    "Polishing your story with the finest digital polish.",
    "Reticulating splines... whatever that means.",
    "The AI is having a coffee break. Be patient.",
    "Weaving narrative threads with the precision of a digital spider.",
    "Your story is more interesting than cat videos, promise.",
    "AI is doing mental push-ups to generate your story.",
    "Consulting the Oracle of Plot Holes for guidance...",
    "AI is currently in deep thought about your story's meaning.",
    "The AI is taking notes on your plot to use in its own story later.",
    "Warning: May contain traces of digital creativity.",
    "Your story is being proofread by grammar robots."
];

let messageIndex = Math.floor(Math.random() * generationMessages.length);

function safeSetItem(key, value) {
    try {
        localStorage.setItem(key, value);
    } catch (error) {
        console.warn(`Unable to save ${key}:`, error);
    }
}

function safeGetItem(key) {
    try {
        return localStorage.getItem(key);
    } catch (error) {
        console.warn(`Unable to read ${key}:`, error);
        return null;
    }
}

function safeRemoveItem(key) {
    try {
        localStorage.removeItem(key);
    } catch (error) {
        console.warn(`Unable to remove ${key}:`, error);
    }
}

function showError(message) {
    if (!errorMessage) return;
    errorMessage.textContent = message;
    errorMessage.classList.remove('d-none');
}

function hideError() {
    if (!errorMessage) return;
    errorMessage.textContent = '';
    errorMessage.classList.add('d-none');
}

function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function truncateStoryContext(storyText, maxLength = 1500) {
    const normalized = (storyText || '').replace(/\s+/g, ' ').trim();
    if (!normalized) return '';
    if (normalized.length <= maxLength) return normalized;
    return `...${normalized.slice(-maxLength)}`;
}

function cleanGeneratedText(rawText, promptText) {
    if (!rawText || typeof rawText !== 'string') {
        return '';
    }

    let cleaned = rawText.trim();

    const promptPrefix = promptText ? promptText.trim() : '';
    if (promptPrefix && cleaned.startsWith(promptPrefix)) {
        cleaned = cleaned.slice(promptPrefix.length).trim();
    }

    const prefixPatterns = [
        'Story so far:',
        'Continuation:',
        'Here is the continuation:',
        'Here is the next part:',
        'Sure! Here is the continuation:',
        'Sure! Here is the next part:',
        'Let me continue the story:',
        'I will continue the story:',
        'Let\'s continue the story:'
    ];

    for (const pattern of prefixPatterns) {
        const index = cleaned.toLowerCase().indexOf(pattern.toLowerCase());
        if (index !== -1) {
            cleaned = cleaned.slice(index + pattern.length).trim();
        }
    }

    cleaned = cleaned
        .replace(new RegExp(`^${escapeRegExp(promptPrefix)}\\s*`, 'i'), '')
        .replace(/^\s*[-*]\s*/gm, '')
        .replace(/^(?:story so far|continuation)\s*:\s*/i, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

    if (!cleaned) {
        return '';
    }

    const blockedPrefixes = [
        '**guidelines:**',
        '**story structure:**',
        '**response format:**',
        '**example interaction pattern:**',
        'let\'s begin our collaborative fantasy novel.',
        'i\'ll start with the opening:',
        'i’ll start with the opening:',
        'here is the continuation:',
        'here is the next part:',
        'story so far:'
    ];

    for (const blockedPrefix of blockedPrefixes) {
        if (cleaned.toLowerCase().startsWith(blockedPrefix)) {
            cleaned = cleaned.slice(blockedPrefix.length).trim();
        }
    }

    if (!cleaned) {
        return '';
    }

    return cleaned.trim();
}

function persistStoryState() {
    if (!storyArea) return;
    safeSetItem(STORY_KEY, storyArea.value);
    if (userInput) {
        safeSetItem(INPUT_KEY, userInput.value);
    }
}

const savedStory = safeGetItem(STORY_KEY);
const savedInput = safeGetItem(INPUT_KEY);

if (storyArea) {
    if (savedStory) {
        storyArea.value = savedStory;
    } else {
        storyArea.value = 'In a world where the sky is made of glass, a young girl named Elara discovers a hidden power within her. ';
    }
}

if (userInput && savedInput) {
    userInput.value = savedInput;
}

window.addEventListener('beforeunload', persistStoryState);

loadModelBtn.addEventListener('click', () => {
    if (isGenerating) {
        showError('Please wait for the current story generation to finish before loading a new model.');
        return;
    }
    loadModelBtn.classList.add('d-none');
    loadingOverlay.classList.remove('d-none');
    initializeModel();
});

async function initializeModel() {
    hideError();
    if (userInput) userInput.disabled = true;
    if (submitBtn) submitBtn.disabled = true;

    let selectedModel = modelSelect.value;
    if (selectedModel === 'custom' && customModelInput.value.trim() !== '') {
        selectedModel = customModelInput.value.trim();
    } else if (selectedModel === 'custom' && customModelInput.value.trim() === '') {
        showError('Please enter a custom model name.');
        console.error('Custom model selected but no model name provided');
        loadingOverlay.classList.add('d-none');
        loadModelBtn.classList.remove('d-none');
        status.textContent = 'No model name provided.';
        return;
    }

    if (!selectedModel || selectedModel === 'custom') {
        showError('Please select a model or enter a custom model name.');
        console.error('No model selected');
        loadingOverlay.classList.add('d-none');
        loadModelBtn.classList.remove('d-none');
        status.textContent = 'No model selected.';
        return;
    }

    status.textContent = `Loading model: ${selectedModel}...`;

    try {
        if (selectedModel.toLowerCase().includes('vit-gpt2')) {
            showError('ViT-GPT2 model is designed for image captioning, not text continuation. Please select a different model.');
            console.error('Invalid model selected for text continuation task');
            loadingOverlay.classList.add('d-none');
            loadModelBtn.classList.remove('d-none');
            status.textContent = 'Please select a different model.';
            return;
        }

        let task;
        if (customModelInput.value.trim() !== '') {
            task = taskTypeSelect.value;
        } else if (selectedModel.toLowerCase().includes('gpt2')) {
            task = 'text-generation';
        } else if (selectedModel.toLowerCase().includes('distilbart')) {
            task = 'summarization';
        } else if (selectedModel.toLowerCase().includes('phi')) {
            task = 'text-generation';
        } else if (selectedModel.toLowerCase().includes('bart')) {
            task = 'summarization';
        } else if (selectedModel.toLowerCase().includes('t5') && selectedModel.toLowerCase().includes('flan')) {
            task = 'text2text-generation';
        } else if (selectedModel.toLowerCase().includes('t5') && !selectedModel.toLowerCase().includes('flan')) {
            task = 'text2text-generation';
        } else if (selectedModel.toLowerCase().includes('lamini') && !selectedModel.toLowerCase().includes('gpt')) {
            task = 'text2text-generation';
        } else if (selectedModel.toLowerCase().includes('text-davinci')) {
            task = 'text-generation';
        } else if (selectedModel.toLowerCase().includes('llama2.c-stories')) {
            task = 'text-generation';
        } else if (selectedModel.toLowerCase().includes('llama')) {
            task = 'text-generation';
        } else if (selectedModel.toLowerCase().includes('qwen') || selectedModel.toLowerCase().includes('tinyllama')) {
            task = 'text-generation';
        } else if (selectedModel.toLowerCase().includes('lamini') && selectedModel.toLowerCase().includes('gpt')) {
            task = 'text-generation';
        } else {
            task = taskTypeSelect.value;
        }

        generator = await pipeline(task, selectedModel, {
            progress_callback: (progress) => {
                const percentage = progress?.progress ? Math.round(progress.progress) : 0;
                status.textContent = `Loading model: ${selectedModel}... (${percentage}%)`;
            }
        });

        status.textContent = `Model ${selectedModel} loaded. Ready to play!`;
        if (userInput) userInput.disabled = false;
        if (submitBtn) submitBtn.disabled = false;
        loadingOverlay.classList.add('d-none');
        if (gameUiContainer) gameUiContainer.classList.remove('d-none');
        currentModel = selectedModel;
        currentTask = task;

        const modelSelectionDiv = document.getElementById('model-selection-container');
        if (modelSelectionDiv) {
            modelSelectionDiv.classList.add('d-none');
        }

        const howToPlayCollapse = document.getElementById('howToPlayCollapse');
        const aboutCollapse = document.getElementById('aboutCollapse');
        const howToPlayButton = document.querySelector('[data-bs-target="#howToPlayCollapse"]');
        const aboutButton = document.querySelector('[data-bs-target="#aboutCollapse"]');

        if (howToPlayCollapse && howToPlayCollapse.classList.contains('show') && howToPlayButton) {
            howToPlayButton.click();
        }

        if (aboutCollapse && aboutCollapse.classList.contains('show') && aboutButton) {
            aboutButton.click();
        }
    } catch (error) {
        showError('Failed to load model. Please try refreshing the page. If the problem persists, your browser might not support the model.');
        console.error(error);
        if (userInput) userInput.disabled = true;
        if (submitBtn) submitBtn.disabled = false;
        loadingOverlay.classList.add('d-none');
        loadModelBtn.classList.remove('d-none');
        status.textContent = 'Model loading failed.';
    }
}

function buildStoryPrompt(storyText) {
    const context = truncateStoryContext(storyText, 1500);

    return [
        'Continue the fantasy story below in a vivid, coherent, and natural style.',
        'Write only the next continuation, 3 to 5 sentences long.',
        'Keep the tone consistent with the story so far and build on the existing characters and world.',
        'End with a natural hook that invites the reader to continue the story.',
        'Do not repeat the whole story, do not add headings, and do not explain the instructions.',
        'Story so far:',
        context,
        'Continuation:'
    ].join('\n');
}

function extractGeneratedText(result, promptText) {
    let generatedText = '';

    if (Array.isArray(result)) {
        const entry = result[0] ?? {};
        generatedText = entry.generated_text || entry.summary_text || entry.text || '';
    } else if (typeof result === 'string') {
        generatedText = result;
    } else if (result && typeof result === 'object') {
        generatedText = result.generated_text || result.summary_text || result.text || JSON.stringify(result);
    } else {
        generatedText = String(result ?? '');
    }

    return cleanGeneratedText(generatedText, promptText);
}

function submitCurrentEntry() {
    if (!storyArea || !userInput) return;
    if (isGenerating) {
        showError('Please wait for the current operation to complete.');
        return;
    }
    if (!storyArea.readOnly) {
        showError('Please save your changes before continuing the story.');
        return;
    }
    if (!generator || !currentModel) {
        showError('Please load an AI model before continuing the story.');
        return;
    }

    const userText = userInput.value.trim();
    if (!userText) {
        showError('Please enter a few words to continue the story.');
        return;
    }

    storyArea.value += `${userText} `;
    persistStoryState();
    generateStory(storyArea.value);
    userInput.value = '';
    safeSetItem(INPUT_KEY, userInput.value);
}

function generateStory(prompt) {
    if (!storyArea || !userInput) return;
    if (isGenerating) {
        showError('Please wait for the current story generation to finish.');
        return;
    }
    if (!generator || !currentModel) {
        showError('Please load an AI model before continuing the story.');
        return;
    }

    const trimmedPrompt = typeof prompt === 'string' ? prompt.trim() : '';
    if (!trimmedPrompt) {
        showError('Please enter a few words to continue the story.');
        return;
    }

    hideError();
    isGenerating = true;
    generatingOverlay.classList.remove('d-none');
    userInput.disabled = true;
    if (submitBtn) submitBtn.disabled = true;

    generatingStatus.textContent = generationMessages[messageIndex];
    messageIndex = (messageIndex + 1) % generationMessages.length;

    if (statusInterval) {
        clearInterval(statusInterval);
    }

    statusInterval = setInterval(() => {
        generatingStatus.textContent = generationMessages[messageIndex];
        messageIndex = (messageIndex + 1) % generationMessages.length;
    }, 2000);

    setTimeout(async () => {
        const fullPrompt = buildStoryPrompt(trimmedPrompt);

        try {
            let result;
            const selectedModel = currentModel.toLowerCase();

            if (selectedModel.includes('gpt2')) {
                result = await generator(fullPrompt, { max_new_tokens: 100, temperature: 0.9, repetition_penalty: 1.2 });
            } else if (selectedModel.includes('distilbart')) {
                result = await generator(fullPrompt, { max_new_tokens: 100, no_repeat_ngram_size: 2 });
            } else if (selectedModel.includes('phi')) {
                result = await generator(fullPrompt, { max_new_tokens: 100, temperature: 0.8, do_sample: true });
            } else if (selectedModel.includes('bart')) {
                result = await generator(fullPrompt, { max_new_tokens: 100, no_repeat_ngram_size: 2 });
            } else if (selectedModel.includes('lamini') && !selectedModel.includes('gpt')) {
                result = await generator(fullPrompt, { max_new_tokens: 100, no_repeat_ngram_size: 2, early_stopping: true });
            } else if (selectedModel.includes('flan')) {
                result = await generator(fullPrompt, { max_new_tokens: 100, no_repeat_ngram_size: 2, early_stopping: true });
            } else if (selectedModel.includes('text-davinci')) {
                result = await generator(fullPrompt, { max_new_tokens: 100, temperature: 0.85, do_sample: true });
            } else if (selectedModel.includes('llama2.c-stories')) {
                result = await generator(fullPrompt, { max_new_tokens: 100, temperature: 0.85, do_sample: true, pad_token_id: 50256 });
            } else if (selectedModel.includes('llama') || selectedModel.includes('tinyllama')) {
                result = await generator(fullPrompt, { max_new_tokens: 100, temperature: 0.8, do_sample: true });
            } else if (selectedModel.includes('qwen')) {
                result = await generator(fullPrompt, { max_new_tokens: 100, temperature: 0.8, do_sample: true });
            } else if (selectedModel.includes('lamini') && selectedModel.includes('gpt')) {
                result = await generator(fullPrompt, { max_new_tokens: 100, temperature: 0.85, do_sample: true });
            } else if (currentTask === 'text-generation') {
                result = await generator(fullPrompt, { max_new_tokens: 100, temperature: 0.8, do_sample: true });
            } else if (currentTask === 'summarization') {
                result = await generator(fullPrompt, { max_new_tokens: 100, no_repeat_ngram_size: 2 });
            } else {
                result = await generator(fullPrompt, { max_new_tokens: 100, no_repeat_ngram_size: 2, early_stopping: true });
            }

            const generatedText = extractGeneratedText(result, fullPrompt);
            if (!generatedText) {
                throw new Error('The model returned an empty response.');
            }

            const trimmedGenerated = generatedText.replace(/\s+/g, ' ').trim();
            if (!trimmedGenerated || trimmedGenerated.length < 20) {
                throw new Error('The model returned an unusable story continuation.');
            }

            storyArea.value += `${trimmedGenerated} `;
            persistStoryState();
        } catch (error) {
            showError('Error generating story. Please try again. If the problem persists, the model might be unavailable.');
            console.error(error);
        } finally {
            if (statusInterval) {
                clearInterval(statusInterval);
                statusInterval = null;
            }

            generatingStatus.textContent = 'Ready to continue!';
            setTimeout(() => {
                generatingOverlay.classList.add('d-none');
                status.textContent = 'Ready to continue!';
                if (userInput) userInput.disabled = false;
                if (submitBtn) submitBtn.disabled = false;
            }, 500);

            isGenerating = false;
        }
    }, 100);
}

submitBtnWrapper.addEventListener('click', () => {
    if (submitBtn.disabled) {
        if (!storyArea.readOnly) {
            showError('Please save your changes before continuing the story.');
        } else {
            showError('Please wait for the current operation to complete.');
        }
        return;
    }

    submitCurrentEntry();
});

userInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        submitCurrentEntry();
    }
});

userInputWrapper.addEventListener('click', () => {
    if (userInput.disabled) {
        if (!storyArea.readOnly) {
            showError('Please save your changes before continuing the story.');
        } else {
            showError('Please wait for the current operation to complete.');
        }
    }
});

copyBtn.addEventListener('click', async () => {
    try {
        await navigator.clipboard.writeText(storyArea.value);
        const originalInnerHTML = copyBtn.innerHTML;
        copyBtn.innerHTML = '<i class="bi bi-clipboard"></i> Copied!';
        setTimeout(() => {
            copyBtn.innerHTML = originalInnerHTML;
        }, 2000);
    } catch (err) {
        console.error('Failed to copy: ', err);
        alert('Failed to copy story to clipboard.');
    }
});

resetBtn.addEventListener('click', () => {
    if (confirm('Are you sure you want to reset the story? This action cannot be undone.')) {
        if (statusInterval) {
            clearInterval(statusInterval);
            statusInterval = null;
        }
        isGenerating = false;
        generatingOverlay.classList.add('d-none');
        storyArea.value = 'In a world where the sky is made of glass, a young girl named Elara discovers a hidden power within her. ';
        userInput.value = '';
        safeRemoveItem(STORY_KEY);
        safeRemoveItem(INPUT_KEY);
        status.textContent = 'Story reset!';
        hideError();
    }
});

editBtn.addEventListener('click', () => {
    if (isGenerating) {
        showError('Please wait for the current generation to finish before editing.');
        return;
    }

    storyArea.readOnly = false;
    editBtn.classList.add('d-none');
    saveBtn.classList.remove('d-none');
    if (submitBtn) submitBtn.disabled = true;
    if (userInput) userInput.disabled = true;
    hideError();
});

saveBtn.addEventListener('click', () => {
    storyArea.readOnly = true;
    editBtn.classList.remove('d-none');
    saveBtn.classList.add('d-none');
    if (submitBtn) submitBtn.disabled = false;
    if (userInput) userInput.disabled = false;
    persistStoryState();
    hideError();
});
