function ElementText()
{
    this.id = null;
    this.value = null;
    this.input = null;
    this.button = null;
    this.defaultValue = null;
    const eventUpdated = new CustomEvent("settingUpdated");

    this.setup = function(parent, labelText, id, defaultValue, constraints = {})
    {
        this.id = id;
        this.defaultValue = defaultValue;
        this.constraints = constraints;

        let storedValue = localStorage.getItem(id);
        if (storedValue != null)
        {
            this.value = storedValue;
        }
        else
        {
            this.value = defaultValue;
        }

        this.buildElement(parent, labelText, this.value, constraints)
        this.button.addEventListener("click", this, false);
        
        // Add validation on blur to clamp values
        if (constraints.min !== undefined || constraints.max !== undefined)
        {
            this.input.addEventListener("blur", this, false);
        }
    }

    this.buildElement = function(parent, labelText, value, constraints)
    {
        this.button = document.createElement("button");
        this.button.className = "overview-button"; 

        let textContent = document.createTextNode(labelText);

        let input = document.createElement("input");
        input.type = "text";
        input.setAttribute("aria-label", labelText);
        input.classList.add("overview-setting-input-text");
        input.value = value;

        this.button.appendChild(textContent);
        this.button.appendChild(input);

        parent.appendChild(this.button);

        this.input = input;
    }

    this.hide = function()
    {
        this.button.style.display = "none";
    }

    this.show = function()
    {
        this.button.style.display = "flex";
    }

    this.save = function()
    {
        this.value = this.input.value;
        localStorage.setItem(this.id, this.value);
    }

    this.setValue = function(value)
    {
        this.value = value;
        this.input.value = value;
    }

    ElementText.prototype.handleEvent = function(event) 
    {
        if (event.type === "click" && event.target.className == "overview-button")
        {
            this.input.select();
        }
        else if (event.type === "blur")
        {
            // Validate and clamp numeric values
            if (this.constraints.min !== undefined || this.constraints.max !== undefined)
            {
                let val = parseFloat(this.input.value);
                if (isNaN(val))
                {
                    this.input.value = this.value || this.defaultValue;
                    return;
                }
                
                if (this.constraints.min !== undefined && val < this.constraints.min)
                {
                    val = this.constraints.min;
                }
                if (this.constraints.max !== undefined && val > this.constraints.max)
                {
                    val = this.constraints.max;
                }
                
                this.input.value = val;
                this.value = val;
            }
        }
    }
}